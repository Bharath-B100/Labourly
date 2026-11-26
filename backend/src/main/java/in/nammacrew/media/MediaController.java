package in.nammacrew.media;

import in.nammacrew.media.MediaService.MediaAssetView;
import in.nammacrew.media.MediaService.MediaBytes;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/media")
public class MediaController {

  private final MediaService media;

  public MediaController(MediaService media) {
    this.media = media;
  }

  @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'ADMIN')")
  @ResponseStatus(HttpStatus.CREATED)
  public MediaAssetView upload(
      Authentication auth,
      @RequestParam("file") MultipartFile file,
      @RequestParam(value = "entityType", defaultValue = "WORKER_PORTFOLIO") String entityType,
      @RequestParam(value = "entityId", required = false) UUID entityId) {
    return media.uploadImage(UUID.fromString(auth.getName()), file, entityType, entityId);
  }

  @GetMapping("/{id}")
  public ResponseEntity<byte[]> download(@PathVariable UUID id) {
    MediaBytes data = media.loadImage(id);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(data.contentType()))
        .cacheControl(CacheControl.maxAge(7, TimeUnit.DAYS).cachePublic())
        .body(data.bytes());
  }

  @GetMapping("/entity/{entityType}/{entityId}")
  @PreAuthorize("hasAnyRole('CUSTOMER', 'WORKER', 'ADMIN')")
  public List<MediaAssetView> listForEntity(
      @PathVariable String entityType, @PathVariable UUID entityId) {
    return media.listForEntity(entityType, entityId);
  }
}
