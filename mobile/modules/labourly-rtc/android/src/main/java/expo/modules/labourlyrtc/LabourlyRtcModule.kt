package expo.modules.labourlyrtc

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Native Expo WebRTC bridge powering private in-app voice and video calls inside Labourly.
 */
class LabourlyRtcModule : Module(), LabourlyRtcEngine.Listener {

  private val mainHandler = Handler(Looper.getMainLooper())

  override fun onIceCandidate(sdpMid: String?, sdpMLineIndex: Int, candidate: String) {
    if (candidate.isBlank()) return
    // WebRTC invokes PeerConnection.Observer on native C++ signaling/network threads.
    // Marshal event emission to the main thread and guard against teardown races so an
    // exception never unwinds across JNI and aborts the process.
    mainHandler.post {
      try {
        sendEvent(
            "onIceCandidate",
            mapOf(
                "sdpMid" to sdpMid,
                "sdpMLineIndex" to sdpMLineIndex,
                "candidate" to candidate,
            ),
        )
      } catch (e: Throwable) {
        Log.w(TAG, "Failed to dispatch onIceCandidate event", e)
      }
    }
  }

  override fun onConnectionStateChanged(state: String) {
    mainHandler.post {
      try {
        sendEvent("onConnectionState", mapOf("state" to state))
      } catch (e: Throwable) {
        Log.w(TAG, "Failed to dispatch onConnectionState event", e)
      }
    }
  }

  private fun requireCallPermissions(context: Context, callType: String) {
    val micGranted =
        ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
    check(micGranted) { "Microphone permission is required for in-app calls." }
    if (callType == "VIDEO") {
      val camGranted =
          ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
              PackageManager.PERMISSION_GRANTED
      check(camGranted) { "Camera permission is required for video calls." }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("LabourlyRtc")
    Events("onIceCandidate", "onConnectionState")

    OnCreate {
      LabourlyRtcEngine.setListener(this@LabourlyRtcModule)
    }

    OnDestroy {
      LabourlyRtcEngine.setListener(null)
      mainHandler.removeCallbacksAndMessages(null)
      LabourlyRtcEngine.endSession(appContext.reactContext)
    }

    AsyncFunction("createOffer") Coroutine { callType: String, iceServers: List<Map<String, Any?>> ->
      val context = appContext.reactContext ?: error("WebRTC unavailable.")
      requireCallPermissions(context, callType)
      LabourlyRtcEngine.setListener(this@LabourlyRtcModule)
      try {
        val sdp = LabourlyRtcEngine.createOffer(context, callType, iceServers)
        mapOf("sdp" to sdp)
      } catch (e: Exception) {
        Log.e(TAG, "createOffer failed for callType=$callType", e)
        throw e
      }
    }

    AsyncFunction("acceptOffer") Coroutine {
        callType: String,
        offerSdp: String,
        iceServers: List<Map<String, Any?>> ->
      val context = appContext.reactContext ?: error("WebRTC unavailable.")
      requireCallPermissions(context, callType)
      LabourlyRtcEngine.setListener(this@LabourlyRtcModule)
      try {
        val sdp = LabourlyRtcEngine.acceptOffer(context, callType, offerSdp, iceServers)
        mapOf("sdp" to sdp)
      } catch (e: Exception) {
        Log.e(TAG, "acceptOffer failed for callType=$callType", e)
        throw e
      }
    }

    AsyncFunction("setRemoteAnswer") Coroutine { answerSdp: String ->
      LabourlyRtcEngine.setRemoteAnswer(answerSdp)
    }

    AsyncFunction("addIceCandidate") Coroutine {
        sdpMid: String?,
        sdpMLineIndex: Int,
        candidate: String ->
      if (candidate.isNotBlank()) {
        LabourlyRtcEngine.addIceCandidate(
            if (sdpMid.isNullOrBlank()) null else sdpMid,
            sdpMLineIndex,
            candidate,
        )
      }
    }

    AsyncFunction("setMuted") Coroutine { muted: Boolean ->
      LabourlyRtcEngine.setMuted(muted)
    }

    AsyncFunction("setSpeakerEnabled") Coroutine { enabled: Boolean ->
      withContext(Dispatchers.Main) {
        val context = appContext.reactContext ?: return@withContext
        LabourlyRtcEngine.setSpeakerEnabled(context, enabled)
      }
    }

    AsyncFunction("setCameraEnabled") Coroutine { enabled: Boolean ->
      LabourlyRtcEngine.setCameraEnabled(enabled)
    }

    AsyncFunction("switchCamera") Coroutine { ->
      LabourlyRtcEngine.switchCamera()
    }

    AsyncFunction("endSession") Coroutine { ->
      LabourlyRtcEngine.endSession(appContext.reactContext)
    }

    View(LabourlyRtcVideoView::class) {
      Prop("role") { view: LabourlyRtcVideoView, role: String ->
        view.setRole(role)
      }
      Prop("mirror") { view: LabourlyRtcVideoView, mirror: Boolean ->
        view.setMirror(mirror)
      }
    }
  }

  companion object {
    private const val TAG = "LabourlyRtc"
  }
}
