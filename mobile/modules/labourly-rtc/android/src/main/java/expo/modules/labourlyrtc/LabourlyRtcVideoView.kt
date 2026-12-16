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
  private var rendererInitialized = false

  init {
    addView(
        renderer,
        LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.MATCH_PARENT,
        ),
    )
    ensureRendererInitialized()
  }

  private fun ensureRendererInitialized() {
    if (rendererInitialized) return
    try {
      renderer.init(LabourlyRtcEngine.getEglContext(context), null)
      renderer.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
      renderer.setEnableHardwareScaler(true)
      rendererInitialized = true
    } catch (_: Exception) {
      rendererInitialized = false
    }
  }

  fun setRole(role: String) {
    val next = if (role == "local") "local" else "remote"
    if (attached && currentRole == next) return
    if (attached) {
      LabourlyRtcEngine.detachRenderer(currentRole, renderer)
    }
    currentRole = next
    ensureRendererInitialized()
    if (!rendererInitialized) return
    renderer.setZOrderMediaOverlay(next == "local")
    LabourlyRtcEngine.attachRenderer(next, renderer)
    attached = true
  }

  fun setMirror(mirror: Boolean) {
    if (!rendererInitialized) return
    try {
      renderer.setMirror(mirror)
    } catch (_: Exception) {}
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    ensureRendererInitialized()
    if (!attached && rendererInitialized) {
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
    if (rendererInitialized) {
      try {
        renderer.release()
      } catch (_: Exception) {}
      rendererInitialized = false
    }
    super.onDetachedFromWindow()
  }
}
