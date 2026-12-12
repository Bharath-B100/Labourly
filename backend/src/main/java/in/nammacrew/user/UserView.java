package in.nammacrew.user;

import java.util.List;
import java.util.UUID;

public record UserView(
    UUID id,
    String phone,
    String fullName,
    List<String> roles,
    String onboardingState,
    String onboardingStep,
    String contactPhone,
    String email) {
  public UserView(
      UUID id,
      String phone,
      String fullName,
      List<String> roles,
      String onboardingState,
      String onboardingStep,
      String contactPhone) {
    this(id, phone, fullName, roles, onboardingState, onboardingStep, contactPhone, null);
  }

  public static UserView from(User user) {
    return new UserView(
        user.getId(),
        user.getPhone() == null ? "" : user.getPhone(),
        user.getDisplayName(),
        user.getRoles().stream().map(Role::getCode).sorted().toList(),
        user.getOnboardingState(),
        user.getOnboardingStep(),
        user.getContactPhone(),
        user.getEmail());
  }
}
