package in.nammacrew.marketplace;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class MarketplaceDTOs {
  public record WorkerCard(
      UUID id,
      String name,
      String profilePhotoUrl,
      String workerType,
      String trade,
      List<String> skills,
      short experienceYears,
      Integer teamSize,
      String availability,
      String district,
      String city,
      String state,
      String verificationStatus,
      Double averageRating,
      int reviewCount,
      String passportTier,
      Integer verifiedDays) {
    public WorkerCard(
        UUID id,
        String name,
        String profilePhotoUrl,
        String workerType,
        String trade,
        List<String> skills,
        short experienceYears,
        Integer teamSize,
        String availability,
        String district,
        String city,
        String state,
        String verificationStatus) {
      this(
          id,
          name,
          profilePhotoUrl,
          workerType,
          trade,
          skills,
          experienceYears,
          teamSize,
          availability,
          district,
          city,
          state,
          verificationStatus,
          null,
          0,
          null,
          null);
    }

    public WorkerCard(
        UUID id,
        String name,
        String profilePhotoUrl,
        String workerType,
        String trade,
        List<String> skills,
        short experienceYears,
        Integer teamSize,
        String availability,
        String district,
        String city,
        String state,
        String verificationStatus,
        Double averageRating,
        int reviewCount) {
      this(
          id,
          name,
          profilePhotoUrl,
          workerType,
          trade,
          skills,
          experienceYears,
          teamSize,
          availability,
          district,
          city,
          state,
          verificationStatus,
          averageRating,
          reviewCount,
          null,
          null);
    }
  }

  public record RequirementView(
      UUID id,
      String title,
      String description,
      String trade,
      List<String> skills,
      int workerCount,
      Instant startsAt,
      Instant endsAt,
      String city,
      String district,
      String state,
      String status,
      Instant createdAt,
      int quoteCount) {
    public RequirementView(
        UUID id,
        String title,
        String description,
        String trade,
        List<String> skills,
        int workerCount,
        Instant startsAt,
        Instant endsAt,
        String city,
        String district,
        String state,
        String status,
        Instant createdAt) {
      this(
          id,
          title,
          description,
          trade,
          skills,
          workerCount,
          startsAt,
          endsAt,
          city,
          district,
          state,
          status,
          createdAt,
          0);
    }
  }

  public record RequirementForm(
      String title,
      String description,
      UUID tradeId,
      List<UUID> skillIds,
      int workerCount,
      Instant startsAt,
      Instant endsAt,
      String city,
      String district,
      String stateCode,
      Double lat,
      Double lng,
      String locationSource,
      String locationStateId,
      String locationCityId) {
    public RequirementForm(
        String title,
        String description,
        UUID tradeId,
        List<UUID> skillIds,
        int workerCount,
        Instant startsAt,
        Instant endsAt,
        String city,
        String district,
        String stateCode,
        Double lat,
        Double lng) {
      this(
          title,
          description,
          tradeId,
          skillIds,
          workerCount,
          startsAt,
          endsAt,
          city,
          district,
          stateCode,
          lat,
          lng,
          null,
          null,
          null);
    }
  }

  public record Paginated<T>(List<T> items, int total, int page, int size) {}

  public record MatchReason(String type, String explanation) {}

  public record MatchedWorker(WorkerCard worker, List<MatchReason> reasons, int score) {}
}
