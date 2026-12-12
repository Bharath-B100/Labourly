package expo.modules.labourlyrtc

import android.content.Context
import android.widget.LinearLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer

class LabourlyRtcVideoView(context: Context, appContext: AppContext) :
    ExpoView(context, appContext) {

  override val shouldUseAndroidLayout: Boolean = true

  private val renderer = SurfaceViewRenderer(context)
  private var currentRole = "remote"
  private var attached = false

  init {
    addView(
        renderer,
        LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.MATCH_PARENT,
        ),
    )
    renderer.init(LabourlyRtcEngine.getEglContext(context), null)
    renderer.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
    renderer.setEnableHardwareScaler(true)
  }

  fun setRole(role: String) {
    val next = if (role == "local") "local" else "remote"
    if (attached && currentRole == next) return
    if (attached) {
      LabourlyRtcEngine.detachRenderer(currentRole, renderer)
    }
    currentRole = next
    renderer.setZOrderMediaOverlay(next == "local")
    LabourlyRtcEngine.attachRenderer(next, renderer)
    attached = true
  }

  fun setMirror(mirror: Boolean) {
    renderer.setMirror(mirror)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (!attached) {
      renderer.setZOrderMediaOverlay(currentRole == "local")
      LabourlyRtcEngine.attachRenderer(currentRole, renderer)
      attached = true
    }
  }

  override fun onDetachedFromWindow() {
    if (attached) {
      LabourlyRtcEngine.detachRenderer(currentRole, renderer)
      attached = false
    }
    try {
      renderer.release()
    } catch (_: Exception) {}
    super.onDetachedFromWindow()
  }
}
