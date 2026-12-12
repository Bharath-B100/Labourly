package expo.modules.labourlyrtc

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.util.concurrent.CopyOnWriteArraySet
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
  private var localVideoTrack: VideoTrack? = null
  private var remoteVideoTrack: VideoTrack? = null
  private var videoCapturer: CameraVideoCapturer? = null
  private var surfaceTextureHelper: SurfaceTextureHelper? = null

  private var remoteSet = false
  private val pendingRemoteIce = mutableListOf<IceCandidate>()
  private var isFrontCamera = true
  private var activeAudioManager: AudioManager? = null
  private var savedAudioMode: Int = AudioManager.MODE_NORMAL
  private var listener: Listener? = null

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
      PeerConnectionFactory.initialize(
          PeerConnectionFactory.InitializationOptions.builder(appContext)
              .setEnableInternalTracer(false)
              .createInitializationOptions(),
      )
      val egl = EglBase.create()
      val adm =
          JavaAudioDeviceModule.builder(appContext)
              .setUseHardwareAcousticEchoCanceler(true)
              .setUseHardwareNoiseSuppressor(true)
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
    }
  }

  fun attachRenderer(role: String, renderer: SurfaceViewRenderer) {
    mainHandler.post {
      if (role == "local") {
        localRenderers.add(renderer)
        renderer.setMirror(isFrontCamera)
        localVideoTrack?.addSink(renderer)
      } else {
        remoteRenderers.add(renderer)
        renderer.setMirror(false)
        remoteVideoTrack?.addSink(renderer)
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
    prepareSession(context.applicationContext, callType == "VIDEO", iceServersInput)
    val pc = peerConnection ?: error("WebRTC peer connection unavailable")
    val constraints = offerAnswerConstraints(callType == "VIDEO")
    val offer = createSdpAsync { obs -> pc.createOffer(obs, constraints) }
    setLocalSdpAsync(pc, offer)
    return offer.description
  }

  suspend fun acceptOffer(
      context: Context,
      callType: String,
      offerSdp: String,
      iceServersInput: List<Map<String, Any?>>,
  ): String {
    prepareSession(context.applicationContext, callType == "VIDEO", iceServersInput)
    val pc = peerConnection ?: error("WebRTC peer connection unavailable")
    setRemoteSdpAsync(pc, SessionDescription(SessionDescription.Type.OFFER, offerSdp))
    drainPendingRemoteIce(pc)
    val constraints = offerAnswerConstraints(callType == "VIDEO")
    val answer = createSdpAsync { obs -> pc.createAnswer(obs, constraints) }
    setLocalSdpAsync(pc, answer)
    return answer.description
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
    synchronized(lock) {
      remoteSet = false
      pendingRemoteIce.clear()

      val localTrack = localVideoTrack
      val remoteTrack = remoteVideoTrack
      mainHandler.post {
        localRenderers.forEach { r ->
          try {
            localTrack?.removeSink(r)
          } catch (_: Exception) {}
        }
        remoteRenderers.forEach { r ->
          try {
            remoteTrack?.removeSink(r)
          } catch (_: Exception) {}
        }
      }

      try {
        videoCapturer?.stopCapture()
      } catch (_: Exception) {}
      try {
        videoCapturer?.dispose()
      } catch (_: Exception) {}
      videoCapturer = null

      try {
        surfaceTextureHelper?.dispose()
      } catch (_: Exception) {}
      surfaceTextureHelper = null

      try {
        localVideoTrack?.dispose()
      } catch (_: Exception) {}
      localVideoTrack = null

      try {
        localVideoSource?.dispose()
      } catch (_: Exception) {}
      localVideoSource = null

      remoteVideoTrack = null

      try {
        localAudioTrack?.dispose()
      } catch (_: Exception) {}
      localAudioTrack = null

      try {
        localAudioSource?.dispose()
      } catch (_: Exception) {}
      localAudioSource = null

      try {
        peerConnection?.close()
      } catch (_: Exception) {}
      try {
        peerConnection?.dispose()
      } catch (_: Exception) {}
      peerConnection = null

      restoreAudioRoute(context?.applicationContext)
    }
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
        val helper = SurfaceTextureHelper.create("LabourlyCaptureThread", egl.eglBaseContext)
        val vSource = pcf.createVideoSource(capturer.isScreencast)
        capturer.initialize(helper, appContext, vSource.capturerObserver)
        capturer.startCapture(640, 480, 24)
        val vTrack = pcf.createVideoTrack("labourly-video-0", vSource)
        vTrack.setEnabled(true)
        pc.addTrack(vTrack, streamIds)

        synchronized(lock) {
          videoCapturer = capturer
          surfaceTextureHelper = helper
          localVideoSource = vSource
          localVideoTrack = vTrack
        }

        mainHandler.post {
          localRenderers.forEach { r ->
            r.setMirror(isFrontCamera)
            vTrack.addSink(r)
          }
        }
      }
    }
  }

  private fun attachRemoteTrack(track: VideoTrack) {
    remoteVideoTrack = track
    mainHandler.post {
      remoteRenderers.forEach { r ->
        track.addSink(r)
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
  }

  private fun restoreAudioRoute(appContext: Context?) {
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
