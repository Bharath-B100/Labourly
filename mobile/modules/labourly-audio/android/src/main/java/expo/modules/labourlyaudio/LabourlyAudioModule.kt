package expo.modules.labourlyaudio

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Native Android AAC voice-note recorder and audio player for Labourly booking chat.
 * Handles runtime permission verification, live amplitude metering, and playback speed/seek.
 */
class LabourlyAudioModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var recorder: MediaRecorder? = null
  private var recordingFile: File? = null
  private var recordingStartedMs: Long = 0L

  private var player: MediaPlayer? = null
  private var activePlaybackUri: String? = null
  private var playerPrepared = false
  private var requestedSpeed = 1.0f

  private val meterRunnable =
      object : Runnable {
        override fun run() {
          val rec = recorder ?: return
          val rawAmp =
              try {
                rec.maxAmplitude
              } catch (_: Exception) {
                0
              }
          val normalized = min(1.0, max(0.08, rawAmp / 32767.0))
          val elapsed = max(0L, System.currentTimeMillis() - recordingStartedMs)
          sendEvent(
              "onRecordingMeter",
              mapOf("amplitude" to normalized, "durationMs" to elapsed),
          )
          mainHandler.postDelayed(this, 120L)
        }
      }

  private val playbackRunnable =
      object : Runnable {
        override fun run() {
          val mp = player ?: return
          val uri = activePlaybackUri ?: return
          if (!playerPrepared) return
          try {
            val playing = mp.isPlaying
            val pos = mp.currentPosition
            val dur = max(1, mp.duration)
            sendEvent(
                "onPlaybackStatus",
                mapOf(
                    "uri" to uri,
                    "isLoaded" to true,
                    "isPlaying" to playing,
                    "positionMs" to pos,
                    "durationMs" to dur,
                    "didJustFinish" to false,
                ),
            )
            if (playing) {
              mainHandler.postDelayed(this, 150L)
            }
          } catch (_: Exception) {
            // Player released during status tick
          }
        }
      }

  override fun definition() = ModuleDefinition {
    Name("LabourlyAudio")
    Events("onRecordingMeter", "onPlaybackStatus")

    OnDestroy {
      mainHandler.removeCallbacks(meterRunnable)
      mainHandler.removeCallbacks(playbackRunnable)
      releaseRecorder(deleteFile = true)
      releasePlayer()
    }

    AsyncFunction("startRecording") Coroutine { ->
      withContext(Dispatchers.Main) {
        val context = appContext.reactContext ?: error("Audio recorder unavailable.")
        val granted =
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED
        check(granted) { "Microphone permission is required to record voice notes." }

        releasePlayerInternal()
        releaseRecorder(deleteFile = true)

        val outFile = File(context.cacheDir, "voice_${UUID.randomUUID()}.m4a")
        val rec =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
              MediaRecorder(context)
            } else {
              @Suppress("DEPRECATION")
              MediaRecorder()
            }

        try {
          rec.setAudioSource(MediaRecorder.AudioSource.MIC)
          rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
          rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
          rec.setAudioEncodingBitRate(64000)
          rec.setAudioSamplingRate(44100)
          rec.setMaxDuration(180_000) // 3 min max per voice note
          rec.setOutputFile(outFile.absolutePath)
          rec.prepare()
          rec.start()
        } catch (e: Exception) {
          try {
            rec.release()
          } catch (_: Exception) {}
          outFile.delete()
          throw IllegalStateException("Could not start microphone recording: ${e.message}")
        }

        recorder = rec
        recordingFile = outFile
        recordingStartedMs = System.currentTimeMillis()
        mainHandler.post(meterRunnable)
        mapOf("recording" to true)
      }
    }

    AsyncFunction("stopRecording") Coroutine { ->
      withContext(Dispatchers.Main) {
        mainHandler.removeCallbacks(meterRunnable)
        val rec = recorder ?: return@withContext mapOf("tooShort" to true)
        val file = recordingFile
        val elapsedMs = max(0L, System.currentTimeMillis() - recordingStartedMs)

        recorder = null
        recordingFile = null
        recordingStartedMs = 0L

        var stopOk = true
        try {
          rec.stop()
        } catch (_: RuntimeException) {
          stopOk = false
        } finally {
          try {
            rec.release()
          } catch (_: Exception) {}
        }

        if (!stopOk || file == null || !file.exists() || file.length() < 512L || elapsedMs < 600L) {
          file?.delete()
          return@withContext mapOf("tooShort" to true)
        }

        val durationSec = max(1, ((elapsedMs + 500L) / 1000L).toInt())
        mapOf(
            "tooShort" to false,
            "uri" to Uri.fromFile(file).toString(),
            "mimeType" to "audio/mp4",
            "durationSec" to durationSec,
            "fileSize" to file.length(),
        )
      }
    }

    AsyncFunction("cancelRecording") Coroutine { ->
      withContext(Dispatchers.Main) {
        mainHandler.removeCallbacks(meterRunnable)
        releaseRecorder(deleteFile = true)
      }
    }

    AsyncFunction("playAsync") Coroutine { uri: String, speed: Double, headers: Map<String, String>? ->
      withContext(Dispatchers.Main) {
        val context = appContext.reactContext ?: error("Audio player unavailable.")
        requestedSpeed = min(2.0f, max(0.5f, speed.toFloat()))
        releasePlayerInternal()

        val mp = MediaPlayer()
        activePlaybackUri = uri
        playerPrepared = false
        player = mp

        mp.setAudioAttributes(
            AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .build(),
        )
        mp.setOnPreparedListener { ready ->
          playerPrepared = true
          try {
            val params = ready.playbackParams
            params.speed = requestedSpeed
            ready.playbackParams = params
          } catch (_: Exception) {}
          ready.start()
          mainHandler.removeCallbacks(playbackRunnable)
          mainHandler.post(playbackRunnable)
        }
        mp.setOnCompletionListener { finished ->
          mainHandler.removeCallbacks(playbackRunnable)
          val dur = max(1, finished.duration)
          sendEvent(
              "onPlaybackStatus",
              mapOf(
                  "uri" to uri,
                  "isLoaded" to true,
                  "isPlaying" to false,
                  "positionMs" to dur,
                  "durationMs" to dur,
                  "didJustFinish" to true,
              ),
          )
        }
        mp.setOnErrorListener { _, _, _ ->
          mainHandler.removeCallbacks(playbackRunnable)
          sendEvent(
              "onPlaybackStatus",
              mapOf(
                  "uri" to uri,
                  "isLoaded" to false,
                  "isPlaying" to false,
                  "positionMs" to 0,
                  "durationMs" to 0,
                  "didJustFinish" to true,
              ),
          )
          true
        }

        try {
          if (uri.startsWith("http://") || uri.startsWith("https://")) {
            if (!headers.isNullOrEmpty()) {
              mp.setDataSource(context, Uri.parse(uri), headers)
            } else {
              mp.setDataSource(uri)
            }
          } else {
            mp.setDataSource(context, Uri.parse(uri))
          }
          mp.prepareAsync()
        } catch (e: Exception) {
          releasePlayerInternal()
          throw IllegalStateException("Could not play voice note: ${e.message}")
        }
      }
    }

    AsyncFunction("pauseAsync") Coroutine { ->
      withContext(Dispatchers.Main) {
        val mp = player ?: return@withContext
        if (playerPrepared && mp.isPlaying) {
          mp.pause()
          mainHandler.removeCallbacks(playbackRunnable)
          playbackRunnable.run()
        }
      }
    }

    AsyncFunction("resumeAsync") Coroutine { ->
      withContext(Dispatchers.Main) {
        val mp = player ?: return@withContext
        if (playerPrepared && !mp.isPlaying) {
          try {
            val params = mp.playbackParams
            params.speed = requestedSpeed
            mp.playbackParams = params
          } catch (_: Exception) {}
          mp.start()
          mainHandler.removeCallbacks(playbackRunnable)
          mainHandler.post(playbackRunnable)
        }
      }
    }

    AsyncFunction("seekAsync") Coroutine { positionMs: Int ->
      withContext(Dispatchers.Main) {
        val mp = player ?: return@withContext
        if (playerPrepared) {
          mp.seekTo(max(0, positionMs))
          playbackRunnable.run()
        }
      }
    }

    AsyncFunction("setRateAsync") Coroutine { speed: Double ->
      withContext(Dispatchers.Main) {
        requestedSpeed = min(2.0f, max(0.5f, speed.toFloat()))
        val mp = player ?: return@withContext
        if (playerPrepared) {
          try {
            val params = mp.playbackParams
            params.speed = requestedSpeed
            mp.playbackParams = params
          } catch (_: Exception) {}
        }
      }
    }

    AsyncFunction("stopPlaybackAsync") Coroutine { ->
      withContext(Dispatchers.Main) {
        releasePlayerInternal()
      }
    }
  }

  private fun releaseRecorder(deleteFile: Boolean) {
    val rec = recorder
    val file = recordingFile
    recorder = null
    recordingFile = null
    recordingStartedMs = 0L
    if (rec != null) {
      try {
        rec.stop()
      } catch (_: Exception) {}
      try {
        rec.release()
      } catch (_: Exception) {}
    }
    if (deleteFile) {
      file?.delete()
    }
  }

  private fun releasePlayerInternal() {
    mainHandler.removeCallbacks(playbackRunnable)
    val uri = activePlaybackUri
    val mp = player
    player = null
    activePlaybackUri = null
    playerPrepared = false
    if (mp != null) {
      try {
        if (mp.isPlaying) mp.stop()
      } catch (_: Exception) {}
      try {
        mp.release()
      } catch (_: Exception) {}
    }
    if (uri != null) {
      sendEvent(
          "onPlaybackStatus",
          mapOf(
              "uri" to uri,
              "isLoaded" to false,
              "isPlaying" to false,
              "positionMs" to 0,
              "durationMs" to 0,
              "didJustFinish" to false,
          ),
      )
    }
  }

  private fun releasePlayer() {
    releasePlayerInternal()
  }
}
