package in.nammacrew.media;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import java.util.Optional;
import javax.net.ssl.SSLSession;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class MediaStorageSupabaseTest {
  private static final String KEY = "11111111-1111-1111-1111-111111111111.jpg";
  private static final String SUPABASE_BASE =
      "https://exampleproject.supabase.co/storage/v1/object/labourly-media";
  private static final String GENERIC_BASE = "https://media.example.invalid/objects";
  private static final String TOKEN = "test-service-role-token-with-sufficient-length";

  @Test
  @SuppressWarnings("unchecked")
  void supabaseEndpointUsesPostUpsertAuthenticatedGetAndApiKeyHeader() throws Exception {
    HttpClient http = mock(HttpClient.class);
    when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
        .thenAnswer(
            inv -> {
              HttpRequest req = inv.getArgument(0);
              if ("GET".equals(req.method())) {
                return response(200, new ByteArrayInputStream(new byte[] {1, 2, 3}));
              }
              return response(200, null);
            });

    var storage = new MediaStorage("s3", "uploads", SUPABASE_BASE, TOKEN, http);
    assertEquals("s3:" + KEY, storage.save(KEY, new byte[] {1, 2, 3}, "image/jpeg"));
    assertArrayEquals(new byte[] {1, 2, 3}, storage.load("s3:" + KEY));

    var captor = ArgumentCaptor.forClass(HttpRequest.class);
    verify(http, times(2)).send(captor.capture(), any(HttpResponse.BodyHandler.class));
    var upload = captor.getAllValues().get(0);
    var download = captor.getAllValues().get(1);

    assertEquals("POST", upload.method());
    assertEquals(SUPABASE_BASE + "/" + KEY, upload.uri().toString());
    assertEquals("true", upload.headers().firstValue("x-upsert").orElse(null));
    assertEquals("Bearer " + TOKEN, upload.headers().firstValue("Authorization").orElse(null));
    assertEquals(TOKEN, upload.headers().firstValue("apikey").orElse(null));

    assertEquals("GET", download.method());
    assertEquals(
        "https://exampleproject.supabase.co/storage/v1/object/authenticated/labourly-media/" + KEY,
        download.uri().toString());
    assertEquals("Bearer " + TOKEN, download.headers().firstValue("Authorization").orElse(null));
    assertEquals(TOKEN, download.headers().firstValue("apikey").orElse(null));
  }

  @Test
  @SuppressWarnings("unchecked")
  void supabaseSecretKeyUsesApiKeyHeaderWithoutBearerAuthorization() throws Exception {
    String secretKey = "sb_secret_test_only_placeholder_value_0123456789";
    HttpClient http = mock(HttpClient.class);
    when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
        .thenAnswer(
            inv -> {
              HttpRequest req = inv.getArgument(0);
              if ("GET".equals(req.method())) {
                return response(200, new ByteArrayInputStream(new byte[] {4, 5}));
              }
              return response(200, null);
            });

    var storage = new MediaStorage("s3", "uploads", SUPABASE_BASE, secretKey, http);
    assertEquals("s3:" + KEY, storage.save(KEY, new byte[] {4, 5}, "image/jpeg"));
    assertArrayEquals(new byte[] {4, 5}, storage.load("s3:" + KEY));

    var captor = ArgumentCaptor.forClass(HttpRequest.class);
    verify(http, times(2)).send(captor.capture(), any(HttpResponse.BodyHandler.class));
    var upload = captor.getAllValues().get(0);
    var download = captor.getAllValues().get(1);

    assertEquals("POST", upload.method());
    assertEquals(secretKey, upload.headers().firstValue("apikey").orElse(null));
    assertTrue(upload.headers().firstValue("Authorization").isEmpty());
    assertEquals("true", upload.headers().firstValue("x-upsert").orElse(null));

    assertEquals("GET", download.method());
    assertEquals(secretKey, download.headers().firstValue("apikey").orElse(null));
    assertTrue(download.headers().firstValue("Authorization").isEmpty());
  }

  @Test
  @SuppressWarnings("unchecked")
  void supabaseDeleteUsesApiKeyOnlyAndTreats404AsAlreadyDeleted() throws Exception {
    String secretKey = "sb_secret_test_only_placeholder_value_0123456789";
    HttpClient http = mock(HttpClient.class);
    when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
        .thenReturn(response(404, null));

    var storage = new MediaStorage("s3", "uploads", SUPABASE_BASE, secretKey, http);
    assertDoesNotThrow(() -> storage.delete("s3:" + KEY));

    var captor = ArgumentCaptor.forClass(HttpRequest.class);
    verify(http).send(captor.capture(), any(HttpResponse.BodyHandler.class));
    var deleteReq = captor.getValue();

    assertEquals("DELETE", deleteReq.method());
    assertEquals(SUPABASE_BASE + "/" + KEY, deleteReq.uri().toString());
    assertEquals(secretKey, deleteReq.headers().firstValue("apikey").orElse(null));
    assertTrue(deleteReq.headers().firstValue("Authorization").isEmpty());
  }

  @Test
  @SuppressWarnings("unchecked")
  void genericEndpointKeepsPutAndBearerOnlyBehavior() throws Exception {
    HttpClient http = mock(HttpClient.class);
    when(http.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
        .thenReturn(response(200, null));

    var storage = new MediaStorage("s3", "uploads", GENERIC_BASE, TOKEN, http);
    assertEquals("s3:" + KEY, storage.save(KEY, new byte[] {9}, "image/jpeg"));

    var captor = ArgumentCaptor.forClass(HttpRequest.class);
    verify(http).send(captor.capture(), any(HttpResponse.BodyHandler.class));
    var upload = captor.getValue();

    assertEquals("PUT", upload.method());
    assertEquals(GENERIC_BASE + "/" + KEY, upload.uri().toString());
    assertEquals("Bearer " + TOKEN, upload.headers().firstValue("Authorization").orElse(null));
    assertTrue(upload.headers().firstValue("apikey").isEmpty());
  }

  private static <T> HttpResponse<T> response(int status, T body) {
    return new HttpResponse<>() {
      @Override
      public int statusCode() {
        return status;
      }

      @Override
      public HttpRequest request() {
        return null;
      }

      @Override
      public Optional<HttpResponse<T>> previousResponse() {
        return Optional.empty();
      }

      @Override
      public HttpHeaders headers() {
        return HttpHeaders.of(Map.of(), (k, v) -> true);
      }

      @Override
      public T body() {
        return body;
      }

      @Override
      public Optional<SSLSession> sslSession() {
        return Optional.empty();
      }

      @Override
      public URI uri() {
        return URI.create("https://example.invalid");
      }

      @Override
      public HttpClient.Version version() {
        return HttpClient.Version.HTTP_1_1;
      }
    };
  }
}
