package expo.modules.labourlyrtc

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera1Enumerator
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule

/**
 * Thread-safe WebRTC PeerConnection & media session controller shared between LabourlyRtcModule and
 * LabourlyRtcVideoView renderers.
 */
object LabourlyRtcEngine {
  interface Listener {
    fun onIceCandidate(sdpMid: String?, sdpMLineIndex: Int, candidate: String)
    fun onConnectionStateChanged(state: String)
  }

  private const val TAG = "LabourlyRtc"
  private val mainHandler = Handler(Looper.getMainLooper())
  private val lock = Any()

  private var initialized = false
  private var eglBase: EglBase? = null
  private var factory: PeerConnectionFactory? = null
  private var audioDeviceModule: JavaAudioDeviceModule? = null

  private var peerConnection: PeerConnection? = null
  private var localAudioSource: AudioSource? = null
  private var localAudioTrack: AudioTrack? = null
  private var localVideoSource: VideoSource? = null
  @Volatile private var localVideoTrack: VideoTrack? = null
  @Volatile private var remoteVideoTrack: VideoTrack? = null
  private var videoCapturer: CameraVideoCapturer? = null
  private var surfaceTextureHelper: SurfaceTextureHelper? = null

  private var remoteSet = false
  private val pendingRemoteIce = mutableListOf<IceCandidate>()
  private var isFrontCamera = true
  private var activeAudioManager: AudioManager? = null
  private var savedAudioMode: Int = AudioManager.MODE_NORMAL
  @Volatile private var listener: Listener? = null

  private val localRenderers = CopyOnWriteArraySet<SurfaceViewRenderer>()
  private val remoteRenderers = CopyOnWriteArraySet<SurfaceViewRenderer>()

  fun setListener(l: Listener?) {
    listener = l
  }

  fun getEglContext(context: Context): EglBase.Context {
    ensureInitialized(context.applicationContext)
    return eglBase!!.eglBaseContext
  }

  private fun ensureInitialized(appContext: Context) {
    synchronized(lock) {
      if (initialized) return
      Log.d(TAG, "Initializing PeerConnectionFactory")
      PeerConnectionFactory.initialize(
          PeerConnectionFactory.InitializationOptions.builder(appContext)
              .setEnableInternalTracer(false)
              .createInitializationOptions(),
      )
      var egl: EglBase? = null
      var adm: JavaAudioDeviceModule? = null
      try {
        egl = EglBase.create()
        val hwAec =
            try {
              JavaAudioDeviceModule.isBuiltInAcousticEchoCancelerSupported()
            } catch (_: Throwable) {
              false
            }
        val hwNs =
            try {
              JavaAudioDeviceModule.isBuiltInNoiseSuppressorSupported()
            } catch (_: Throwable) {
              false
            }
        adm =
            JavaAudioDeviceModule.builder(appContext)
                .setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
                .setUseHardwareAcousticEchoCanceler(hwAec)
                .setUseHardwareNoiseSuppressor(hwNs)
                .setAudioRecordErrorCallback(
                    object : JavaAudioDeviceModule.AudioRecordErrorCallback {
                      override fun onWebRtcAudioRecordInitError(errorMessage: String?) {
                        Log.e(TAG, "AudioRecord init error: $errorMessage")
                      }

                      override fun onWebRtcAudioRecordStartError(
                          errorCode: JavaAudioDeviceModule.AudioRecordStartErrorCode?,
                          errorMessage: String?,
                      ) {
                        Log.e(TAG, "AudioRecord start error [$errorCode]: $errorMessage")
                      }

                      override fun onWebRtcAudioRecordError(errorMessage: String?) {
                        Log.e(TAG, "AudioRecord error: $errorMessage")
                      }
                    },
                )
                .setAudioTrackErrorCallback(
                    object : JavaAudioDeviceModule.AudioTrackErrorCallback {
                      override fun onWebRtcAudioTrackInitError(errorMessage: String?) {
                        Log.e(TAG, "AudioTrack init error: $errorMessage")
                      }

                      override fun onWebRtcAudioTrackStartError(
                          errorCode: JavaAudioDeviceModule.AudioTrackStartErrorCode?,
                          errorMessage: String?,
                      ) {
                        Log.e(TAG, "AudioTrack start error [$errorCode]: $errorMessage")
                      }

                      override fun onWebRtcAudioTrackError(errorMessage: String?) {
                        Log.e(TAG, "AudioTrack error: $errorMessage")
                      }
                    },
                )
                .createAudioDeviceModule()
        val createdFactory =
            PeerConnectionFactory.builder()
                .setAudioDeviceModule(adm)
                .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
                .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
                .createPeerConnectionFactory()

        eglBase = egl
        audioDeviceModule = adm
        factory = createdFactory
        initialized = true
        Log.d(TAG, "PeerConnectionFactory initialized (hwAec=$hwAec, hwNs=$hwNs)")
      } catch (t: Throwable) {
        try {
          adm?.release()
        } catch (_: Throwable) {}
        try {
          egl?.release()
        } catch (_: Throwable) {}
        throw t
      }
    }
  }

  fun attachRenderer(role: String, renderer: SurfaceViewRenderer) {
    mainHandler.post {
      if (role == "local") {
        localRenderers.add(renderer)
        try {
          renderer.setMirror(isFrontCamera)
          localVideoTrack?.addSink(renderer)
        } catch (_: Exception) {}
      } else {
        remoteRenderers.add(renderer)
        try {
          renderer.setMirror(false)
          remoteVideoTrack?.addSink(renderer)
        } catch (_: Exception) {}
      }
    }
  }

  fun detachRenderer(role: String, renderer: SurfaceViewRenderer) {
    mainHandler.post {
      if (role == "local") {
        localRenderers.remove(renderer)
        try {
          localVideoTrack?.removeSink(renderer)
        } catch (_: Exception) {}
      } else {
        remoteRenderers.remove(renderer)
        try {
          remoteVideoTrack?.removeSink(renderer)
        } catch (_: Exception) {}
      }
    }
  }

  suspend fun createOffer(
      context: Context,
      callType: String,
      iceServersInput: List<Map<String, Any?>>,
  ): String {
    val appContext = context.applicationContext
    try {
      Log.d(TAG, "createOffer start callType=$callType")
      prepareSession(appContext, callType == "VIDEO", iceServersInput)
      val pc = peerConnection ?: error("WebRTC peer connection unavailable")
      val constraints = offerAnswerConstraints(callType == "VIDEO")
      val offer = createSdpAsync { obs -> pc.createOffer(obs, constraints) }
      setLocalSdpAsync(pc, offer)
      Log.d(TAG, "createOffer succeeded callType=$callType")
      return offer.description
    } catch (t: Throwable) {
      endSession(appContext)
      throw t
    }
  }

  suspend fun acceptOffer(
      context: Context,
      callType: String,
      offerSdp: String,
      iceServersInput: List<Map<String, Any?>>,
  ): String {
    val appContext = context.applicationContext
    try {
      Log.d(TAG, "acceptOffer start callType=$callType")
      prepareSession(appContext, callType == "VIDEO", iceServersInput)
      val pc = peerConnection ?: error("WebRTC peer connection unavailable")
      setRemoteSdpAsync(pc, SessionDescription(SessionDescription.Type.OFFER, offerSdp))
      drainPendingRemoteIce(pc)
      val constraints = offerAnswerConstraints(callType == "VIDEO")
      val answer = createSdpAsync { obs -> pc.createAnswer(obs, constraints) }
      setLocalSdpAsync(pc, answer)
      Log.d(TAG, "acceptOffer succeeded callType=$callType")
      return answer.description
    } catch (t: Throwable) {
      endSession(appContext)
      throw t
    }
  }

  suspend fun setRemoteAnswer(answerSdp: String) {
    val pc = peerConnection ?: return
    setRemoteSdpAsync(pc, SessionDescription(SessionDescription.Type.ANSWER, answerSdp))
    drainPendingRemoteIce(pc)
  }

  fun addIceCandidate(sdpMid: String?, sdpMLineIndex: Int, candidate: String) {
    val ice = IceCandidate(sdpMid, sdpMLineIndex, candidate)
    synchronized(lock) {
      val pc = peerConnection ?: return
      if (!remoteSet) {
        pendingRemoteIce.add(ice)
      } else {
        pc.addIceCandidate(ice)
      }
    }
  }

  fun setMuted(muted: Boolean) {
    localAudioTrack?.setEnabled(!muted)
  }

  fun setSpeakerEnabled(context: Context, enabled: Boolean) {
    configureAudioRoute(context.applicationContext, enabled)
  }

  fun setCameraEnabled(enabled: Boolean) {
    localVideoTrack?.setEnabled(enabled)
  }

  fun switchCamera() {
    val cap = videoCapturer ?: return
    cap.switchCamera(
        object : CameraVideoCapturer.CameraSwitchHandler {
          override fun onCameraSwitchDone(frontCamera: Boolean) {
            isFrontCamera = frontCamera
            mainHandler.post {
              localRenderers.forEach { it.setMirror(frontCamera) }
            }
          }

          override fun onCameraSwitchError(errorDescription: String?) {
            // Keep current camera orientation if switch fails on hardware
          }
        },
    )
  }

  fun endSession(context: Context? = null) {
    val capturer: CameraVideoCapturer?
    val helper: SurfaceTextureHelper?
    val localVTrack: VideoTrack?
    val localVSource: VideoSource?
    val remoteVTrack: VideoTrack?
    val localATrack: AudioTrack?
    val localASource: AudioSource?
    val pc: PeerConnection?

    synchronized(lock) {
      remoteSet = false
      pendingRemoteIce.clear()

      capturer = videoCapturer
      helper = surfaceTextureHelper
      localVTrack = localVideoTrack
      localVSource = localVideoSource
      remoteVTrack = remoteVideoTrack
      localATrack = localAudioTrack
      localASource = localAudioSource
      pc = peerConnection

      videoCapturer = null
      surfaceTextureHelper = null
      localVideoTrack = null
      localVideoSource = null
      remoteVideoTrack = null
      localAudioTrack = null
      localAudioSource = null
      peerConnection = null
    }

    // Detach video sinks on the main thread BEFORE disposing tracks to prevent
    // native removeSink-after-dispose races, without holding `lock` (avoids deadlocks).
    if (localVTrack != null || remoteVTrack != null) {
      val detach = Runnable {
        localRenderers.forEach { r ->
          try {
            localVTrack?.removeSink(r)
          } catch (_: Exception) {}
        }
        remoteRenderers.forEach { r ->
          try {
            remoteVTrack?.removeSink(r)
          } catch (_: Exception) {}
        }
      }
      if (Looper.myLooper() == Looper.getMainLooper()) {
        detach.run()
      } else {
        val latch = CountDownLatch(1)
        mainHandler.post {
          try {
            detach.run()
          } finally {
            latch.countDown()
          }
        }
        try {
          latch.await(250, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {}
      }
    }

    try {
      capturer?.stopCapture()
    } catch (_: Exception) {}
    try {
      capturer?.dispose()
    } catch (_: Exception) {}
    try {
      helper?.dispose()
    } catch (_: Exception) {}
    try {
      localVTrack?.dispose()
    } catch (_: Exception) {}
    try {
      localVSource?.dispose()
    } catch (_: Exception) {}
    try {
      localATrack?.dispose()
    } catch (_: Exception) {}
    try {
      localASource?.dispose()
    } catch (_: Exception) {}
    try {
      pc?.close()
    } catch (_: Exception) {}
    try {
      pc?.dispose()
    } catch (_: Exception) {}

    restoreAudioRoute(context?.applicationContext)
  }

  private fun prepareSession(
      appContext: Context,
      withVideo: Boolean,
      iceServersInput: List<Map<String, Any?>>,
  ) {
    endSession(appContext)
    ensureInitialized(appContext)

    configureAudioRoute(appContext, withVideo)

    val pcf = factory ?: error("PeerConnectionFactory unavailable")
    val egl = eglBase ?: error("EglBase unavailable")

    val rtcServers =
        iceServersInput.mapNotNull { entry ->
          val rawUrls = entry["urls"] as? List<*> ?: return@mapNotNull null
          val urls = rawUrls.mapNotNull { it as? String }.filter { it.isNotBlank() }
          if (urls.isEmpty()) return@mapNotNull null
          val builder = PeerConnection.IceServer.builder(urls)
          val username = entry["username"] as? String
          val credential = entry["credential"] as? String
          if (!username.isNullOrBlank()) builder.setUsername(username)
          if (!credential.isNullOrBlank()) builder.setPassword(credential)
          builder.createIceServer()
        }.ifEmpty {
          listOf(PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer())
        }

    val rtcConfig =
        PeerConnection.RTCConfiguration(rtcServers).apply {
          sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
          continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        }

    val pc =
        pcf.createPeerConnection(
            rtcConfig,
            object : PeerConnection.Observer {
              override fun onSignalingChange(state: PeerConnection.SignalingState?) {}

              override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
                if (state != null) {
                  listener?.onConnectionStateChanged(state.name)
                }
              }

              override fun onIceConnectionReceivingChange(receiving: Boolean) {}

              override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}

              override fun onIceCandidate(candidate: IceCandidate?) {
                if (candidate != null) {
                  listener?.onIceCandidate(
                      candidate.sdpMid,
                      candidate.sdpMLineIndex,
                      candidate.sdp,
                  )
                }
              }

              override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) {}

              override fun onAddStream(stream: MediaStream?) {
                val track = stream?.videoTracks?.firstOrNull() ?: return
                attachRemoteTrack(track)
              }

              override fun onRemoveStream(stream: MediaStream?) {}

              override fun onDataChannel(channel: DataChannel?) {}

              override fun onRenegotiationNeeded() {}

              override fun onAddTrack(
                  receiver: RtpReceiver?,
                  mediaStreams: Array<out MediaStream>?,
              ) {
                val track = receiver?.track() as? VideoTrack ?: return
                attachRemoteTrack(track)
              }

              override fun onTrack(transceiver: RtpTransceiver?) {
                val track = transceiver?.receiver?.track() as? VideoTrack ?: return
                attachRemoteTrack(track)
              }

              override fun onConnectionChange(newState: PeerConnection.PeerConnectionState?) {
                if (newState != null) {
                  listener?.onConnectionStateChanged(newState.name)
                }
              }
            },
        ) ?: error("Could not create PeerConnection")

    val streamIds = listOf("labourly-stream")

    val audioConstraints =
        MediaConstraints().apply {
          mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
          mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
          mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
        }
    val audioSource = pcf.createAudioSource(audioConstraints)
    val audioTrack = pcf.createAudioTrack("labourly-audio-0", audioSource)
    audioTrack.setEnabled(true)
    pc.addTrack(audioTrack, streamIds)

    synchronized(lock) {
      peerConnection = pc
      localAudioSource = audioSource
      localAudioTrack = audioTrack
    }

    if (withVideo) {
      val capturer = createCameraCapturer(appContext)
      if (capturer != null) {
        var helper: SurfaceTextureHelper? = null
        var vSource: VideoSource? = null
        var vTrack: VideoTrack? = null
        try {
          helper = SurfaceTextureHelper.create("LabourlyCaptureThread", egl.eglBaseContext)
          vSource = pcf.createVideoSource(capturer.isScreencast)
          capturer.initialize(helper, appContext, vSource.capturerObserver)
          capturer.startCapture(640, 480, 24)
          vTrack = pcf.createVideoTrack("labourly-video-0", vSource)
          vTrack.setEnabled(true)
          pc.addTrack(vTrack, streamIds)
        } catch (t: Throwable) {
          try {
            capturer.stopCapture()
          } catch (_: Throwable) {}
          try {
            capturer.dispose()
          } catch (_: Throwable) {}
          try {
            helper?.dispose()
          } catch (_: Throwable) {}
          try {
            vTrack?.dispose()
          } catch (_: Throwable) {}
          try {
            vSource?.dispose()
          } catch (_: Throwable) {}
          throw t
        }

        synchronized(lock) {
          videoCapturer = capturer
          surfaceTextureHelper = helper
          localVideoSource = vSource
          localVideoTrack = vTrack
        }

        val trackForRender = vTrack
        mainHandler.post {
          localRenderers.forEach { r ->
            try {
              r.setMirror(isFrontCamera)
              trackForRender.addSink(r)
            } catch (_: Exception) {}
          }
        }
      }
    }
  }

  private fun attachRemoteTrack(track: VideoTrack) {
    remoteVideoTrack = track
    mainHandler.post {
      remoteRenderers.forEach { r ->
        try {
          track.addSink(r)
        } catch (_: Exception) {}
      }
    }
  }

  private fun createCameraCapturer(appContext: Context): CameraVideoCapturer? {
    val enumerator =
        if (Camera2Enumerator.isSupported(appContext)) {
          Camera2Enumerator(appContext)
        } else {
          Camera1Enumerator(false)
        }
    val front = enumerator.deviceNames.firstOrNull { enumerator.isFrontFacing(it) }
    val selected = front ?: enumerator.deviceNames.firstOrNull() ?: return null
    isFrontCamera = enumerator.isFrontFacing(selected)
    return enumerator.createCapturer(selected, null)
  }

  private fun configureAudioRoute(appContext: Context, speakerOn: Boolean) {
    try {
      val am = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
      if (activeAudioManager == null) {
        activeAudioManager = am
        savedAudioMode = am.mode
      }
      am.mode = AudioManager.MODE_IN_COMMUNICATION
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (speakerOn) {
          val speaker =
              am.availableCommunicationDevices.firstOrNull {
                it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
              }
          if (speaker != null) {
            am.setCommunicationDevice(speaker)
            return
          }
        } else {
          val earpiece =
              am.availableCommunicationDevices.firstOrNull {
                it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
              }
          if (earpiece != null) {
            am.setCommunicationDevice(earpiece)
            return
          }
          am.clearCommunicationDevice()
          return
        }
      }
      @Suppress("DEPRECATION")
      am.isSpeakerphoneOn = speakerOn
    } catch (e: Exception) {
      Log.w(TAG, "configureAudioRoute failed (speakerOn=$speakerOn)", e)
    }
  }

  private fun restoreAudioRoute(appContext: Context?) {
    try {
      val am =
          activeAudioManager
              ?: (appContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager)
              ?: return
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        try {
          am.clearCommunicationDevice()
        } catch (_: Exception) {}
      }
      @Suppress("DEPRECATION")
      am.isSpeakerphoneOn = false
      am.mode = savedAudioMode
      activeAudioManager = null
    } catch (e: Exception) {
      Log.w(TAG, "restoreAudioRoute failed", e)
      activeAudioManager = null
    }
  }

  private fun drainPendingRemoteIce(pc: PeerConnection) {
    synchronized(lock) {
      remoteSet = true
      pendingRemoteIce.forEach { pc.addIceCandidate(it) }
      pendingRemoteIce.clear()
    }
  }

  private fun offerAnswerConstraints(withVideo: Boolean): MediaConstraints =
      MediaConstraints().apply {
        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
        mandatory.add(
            MediaConstraints.KeyValuePair("OfferToReceiveVideo", if (withVideo) "true" else "false"),
        )
      }

  private suspend fun createSdpAsync(
      block: (SdpObserver) -> Unit,
  ): SessionDescription =
      suspendCancellableCoroutine { cont ->
        block(
            object : SdpObserver {
              override fun onCreateSuccess(sdp: SessionDescription?) {
                if (!cont.isActive) return
                if (sdp != null) cont.resume(sdp)
                else cont.resumeWithException(IllegalStateException("Missing SDP"))
              }

              override fun onSetSuccess() {}

              override fun onCreateFailure(err: String?) {
                if (cont.isActive) {
                  cont.resumeWithException(IllegalStateException(err ?: "SDP creation failed"))
                }
              }

              override fun onSetFailure(err: String?) {}
            },
        )
      }

  private suspend fun setLocalSdpAsync(pc: PeerConnection, sdp: SessionDescription) =
      suspendCancellableCoroutine<Unit> { cont ->
        pc.setLocalDescription(
            object : SdpObserver {
              override fun onCreateSuccess(p0: SessionDescription?) {}

              override fun onSetSuccess() {
                if (cont.isActive) cont.resume(Unit)
              }

              override fun onCreateFailure(p0: String?) {}

              override fun onSetFailure(err: String?) {
                if (cont.isActive) {
                  cont.resumeWithException(IllegalStateException(err ?: "Local SDP failed"))
                }
              }
            },
            sdp,
        )
      }

  private suspend fun setRemoteSdpAsync(pc: PeerConnection, sdp: SessionDescription) =
      suspendCancellableCoroutine<Unit> { cont ->
        pc.setRemoteDescription(
            object : SdpObserver {
              override fun onCreateSuccess(p0: SessionDescription?) {}

              override fun onSetSuccess() {
                if (cont.isActive) cont.resume(Unit)
              }

              override fun onCreateFailure(p0: String?) {}

              override fun onSetFailure(err: String?) {
                if (cont.isActive) {
                  cont.resumeWithException(IllegalStateException(err ?: "Remote SDP failed"))
                }
              }
            },
            sdp,
        )
      }
}
