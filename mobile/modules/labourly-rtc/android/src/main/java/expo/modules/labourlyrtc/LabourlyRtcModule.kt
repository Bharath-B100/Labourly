package expo.modules.labourlyrtc

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Native Expo WebRTC bridge powering private in-app voice and video calls inside Labourly.
 */
class LabourlyRtcModule : Module(), LabourlyRtcEngine.Listener {

  override fun onIceCandidate(sdpMid: String?, sdpMLineIndex: Int, candidate: String) {
    sendEvent(
        "onIceCandidate",
        mapOf(
            "sdpMid" to (sdpMid ?: ""),
            "sdpMLineIndex" to sdpMLineIndex,
            "candidate" to candidate,
        ),
    )
  }

  override fun onConnectionStateChanged(state: String) {
    sendEvent("onConnectionState", mapOf("state" to state))
  }

  override fun definition() = ModuleDefinition {
    Name("LabourlyRtc")
    Events("onIceCandidate", "onConnectionState")

    OnCreate {
      LabourlyRtcEngine.setListener(this@LabourlyRtcModule)
    }

    OnDestroy {
      LabourlyRtcEngine.setListener(null)
      LabourlyRtcEngine.endSession(appContext.reactContext)
    }

    AsyncFunction("createOffer") Coroutine { callType: String, iceServers: List<Map<String, Any?>> ->
      val context = appContext.reactContext ?: error("WebRTC unavailable.")
      LabourlyRtcEngine.setListener(this@LabourlyRtcModule)
      val sdp = LabourlyRtcEngine.createOffer(context, callType, iceServers)
      mapOf("sdp" to sdp)
    }

    AsyncFunction("acceptOffer") Coroutine {
        callType: String,
        offerSdp: String,
        iceServers: List<Map<String, Any?>> ->
      val context = appContext.reactContext ?: error("WebRTC unavailable.")
      LabourlyRtcEngine.setListener(this@LabourlyRtcModule)
      val sdp = LabourlyRtcEngine.acceptOffer(context, callType, offerSdp, iceServers)
      mapOf("sdp" to sdp)
    }

    AsyncFunction("setRemoteAnswer") Coroutine { answerSdp: String ->
      LabourlyRtcEngine.setRemoteAnswer(answerSdp)
    }

    AsyncFunction("addIceCandidate") Coroutine {
        sdpMid: String?,
        sdpMLineIndex: Int,
        candidate: String ->
      LabourlyRtcEngine.addIceCandidate(sdpMid, sdpMLineIndex, candidate)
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
}
