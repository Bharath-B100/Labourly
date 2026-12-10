package expo.modules.labourlyimagepicker

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.OpenableColumns
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Zero-dependency Android image picker with MIME/size validation, EXIF normalization,
 * downscaling (max 1280px), and JPEG compression under the 5 MB backend cap.
 */
class LabourlyImagePickerModule : Module() {
  private val pickRequestCode = 0x4C49
  private val maxDimensionPx = 1280
  private val maxRawBytes = 25L * 1024L * 1024L
  private val maxOutputBytes = 5 * 1024 * 1024
  private val supportedTypes = setOf("image/jpeg", "image/jpg", "image/png", "image/webp")
  private val pendingPick = AtomicReference<CompletableDeferred<Uri?>?>(null)

  override fun definition() = ModuleDefinition {
    Name("LabourlyImagePicker")

    OnActivityResult { _, payload ->
      if (payload.requestCode != pickRequestCode) return@OnActivityResult
      val deferred = pendingPick.getAndSet(null) ?: return@OnActivityResult
      val chosen =
          if (payload.resultCode == Activity.RESULT_OK) {
            payload.data?.data
                ?: payload.data?.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
          } else {
            null
          }
      deferred.complete(chosen)
    }

    AsyncFunction("pickImage") Coroutine { ->
      val deferred = CompletableDeferred<Uri?>()
      check(pendingPick.compareAndSet(null, deferred)) {
        "Image picker is already open."
      }
      val uri =
          try {
            withContext(Dispatchers.Main) {
              val activity =
                  appContext.currentActivity
                      ?: error("Open the app before selecting a photo.")
              val openDocIntent =
                  Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                    putExtra(
                        Intent.EXTRA_MIME_TYPES,
                        arrayOf("image/jpeg", "image/png", "image/webp"),
                    )
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                  }
              try {
                activity.startActivityForResult(openDocIntent, pickRequestCode)
              } catch (_: ActivityNotFoundException) {
                val fallbackIntent =
                    Intent(Intent.ACTION_GET_CONTENT).apply {
                      addCategory(Intent.CATEGORY_OPENABLE)
                      type = "image/*"
                    }
                activity.startActivityForResult(
                    Intent.createChooser(fallbackIntent, "Select profile photo"),
                    pickRequestCode,
                )
              }
            }
            deferred.await()
          } finally {
            pendingPick.compareAndSet(deferred, null)
          }

      if (uri == null) {
        return@Coroutine mapOf("cancelled" to true)
      }

      withContext(Dispatchers.IO) {
        val context =
            appContext.reactContext
                ?: appContext.currentActivity?.applicationContext
                ?: error("Android application context is unavailable.")
        processSelectedImage(context, uri)
      }
    }
  }

  private fun processSelectedImage(context: Context, uri: Uri): Map<String, Any> {
    val resolver = context.contentResolver
    val mime = (resolver.getType(uri) ?: "").lowercase().trim()
    val rawName = queryDisplayName(context, uri)
    val inferredMime =
        when {
          mime in supportedTypes -> mime
          rawName.endsWith(".png", ignoreCase = true) -> "image/png"
          rawName.endsWith(".webp", ignoreCase = true) -> "image/webp"
          rawName.endsWith(".jpg", ignoreCase = true) ||
              rawName.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
          else -> mime
        }
    if (inferredMime !in supportedTypes) {
      throw IllegalArgumentException("Only JPEG, PNG, and WebP photos are supported.")
    }

    val rawSize = querySize(context, uri)
    if (rawSize > maxRawBytes) {
      throw IllegalArgumentException("Selected image is too large. Choose an image under 25 MB.")
    }

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { stream ->
      BitmapFactory.decodeStream(stream, null, bounds)
    } ?: throw IllegalStateException("Could not open selected image.")

    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
      throw IllegalArgumentException("Selected file is not a valid image.")
    }

    val decodeOptions =
        BitmapFactory.Options().apply {
          inSampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDimensionPx)
        }
    val decoded =
        resolver.openInputStream(uri)?.use { stream ->
          BitmapFactory.decodeStream(stream, null, decodeOptions)
        } ?: throw IllegalStateException("Could not read selected image.")

    val oriented = applyExifOrientation(context, uri, decoded)
    val scaled = scaleToMax(oriented, maxDimensionPx)

    val outFile = File(context.cacheDir, "labourly-avatar-${UUID.randomUUID()}.jpg")
    var quality = 85
    var compressed: ByteArray
    val buffer = ByteArrayOutputStream()
    do {
      buffer.reset()
      scaled.compress(Bitmap.CompressFormat.JPEG, quality, buffer)
      compressed = buffer.toByteArray()
      quality -= 12
    } while (compressed.size > maxOutputBytes && quality >= 45)

    if (scaled !== oriented && !scaled.isRecycled) scaled.recycle()
    if (oriented !== decoded && !oriented.isRecycled) oriented.recycle()
    if (!decoded.isRecycled) decoded.recycle()

    if (compressed.size > maxOutputBytes) {
      throw IllegalArgumentException("Compressed image still exceeds 5 MB. Choose a smaller photo.")
    }

    outFile.writeBytes(compressed)
    return mapOf(
        "cancelled" to false,
        "uri" to Uri.fromFile(outFile).toString(),
        "fileName" to "profile-${UUID.randomUUID()}.jpg",
        "mimeType" to "image/jpeg",
        "fileSize" to compressed.size.toLong(),
    )
  }

  private fun calculateInSampleSize(width: Int, height: Int, maxDim: Int): Int {
    var sampleSize = 1
    while ((width / sampleSize) > maxDim * 2 || (height / sampleSize) > maxDim * 2) {
      sampleSize *= 2
    }
    return sampleSize
  }

  private fun applyExifOrientation(context: Context, uri: Uri, bitmap: Bitmap): Bitmap {
    val orientation =
        try {
          context.contentResolver.openInputStream(uri)?.use { stream ->
            ExifInterface(stream)
                .getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL,
                )
          } ?: ExifInterface.ORIENTATION_NORMAL
        } catch (_: Exception) {
          ExifInterface.ORIENTATION_NORMAL
        }

    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
      else -> return bitmap
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
  }

  private fun scaleToMax(bitmap: Bitmap, maxDim: Int): Bitmap {
    val maxSide = maxOf(bitmap.width, bitmap.height)
    if (maxSide <= maxDim) return bitmap
    val ratio = maxDim.toFloat() / maxSide.toFloat()
    val targetW = maxOf(1, (bitmap.width * ratio).toInt())
    val targetH = maxOf(1, (bitmap.height * ratio).toInt())
    return Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
  }

  private fun queryDisplayName(context: Context, uri: Uri): String {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { cursor ->
          if (cursor.moveToFirst()) {
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0) return cursor.getString(idx) ?: ""
          }
        }
    return uri.lastPathSegment ?: ""
  }

  private fun querySize(context: Context, uri: Uri): Long {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
        ?.use { cursor ->
          if (cursor.moveToFirst()) {
            val idx = cursor.getColumnIndex(OpenableColumns.SIZE)
            if (idx >= 0) return cursor.getLong(idx)
          }
        }
    return 0L
  }
}
