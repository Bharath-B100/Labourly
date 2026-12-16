# Labourly – Construction Workforce Marketplace

### Find Skilled Workers. Build Reliable Teams. Get Work Done.

**Labourly** is an India-first construction and skilled-trades workforce marketplace designed to connect customers with verified individual workers and professional crew teams.

The platform simplifies how people discover skilled workers, post construction requirements, receive quotations, manage bookings, and communicate throughout a project — all through a single digital platform.

Unlike traditional worker-discovery platforms, Labourly brings together workforce discovery, team-based hiring, job management, secure communication, and work tracking into one integrated ecosystem.

**Designed, architected and developed by Bharath Raj B.**

---

## Project Overview

Finding reliable construction workers and managing construction-related work can be challenging. Customers often depend on personal references, phone calls, and fragmented communication to find workers and coordinate projects.

Labourly aims to solve these problems by providing a structured digital marketplace where:

- Customers can discover skilled professionals based on location, trade, and availability.
- Individual workers can create professional profiles and find work opportunities.
- Crew leaders can register and manage teams.
- Customers can post job requirements and receive quotations.
- Workers and customers can negotiate, confirm bookings, and track work progress.
- Both parties can communicate privately without exposing their personal phone numbers.

The long-term vision is to build a reliable digital infrastructure for India's construction and skilled-trades workforce.

## Key Features

### 1. Authentication & User Management
- Google Sign-In authentication.
- Secure JWT-based authentication.
- Refresh-token rotation and session revocation.
- Separate Customer and Worker roles.
- Guided worker onboarding.
- Individual worker and crew/team registration.
- Profile management with profile photo uploads.
- Trade, skill, experience, and work-location information.

### 2. Location-Based Worker Discovery
- Indian cities and districts catalog containing 3,781 locations.
- GPS-based and manual location selection.
- Distance-based worker discovery.
- Trade and availability filters.
- Location-aware worker matching.
- Saved workers and repeat-hiring capabilities.
- Crew-based discovery.

### 3. Jobs, Quotations & Bookings
- Customers can post construction and service requirements.
- Workers can discover relevant job opportunities.
- Workers can submit quotations.
- Customers and workers can negotiate quotations.
- Booking confirmation and rescheduling.
- Crew-lead and team-based job allocation.
- Attendance tracking and work logs.
- Wage-guarantee ledger.
- Work passport and job history.
- Dispute and rework workflows.

### 4. Secure In-App Communication

Labourly prioritizes user privacy and secure communication.

- Real-time booking-based chat.
- Zero phone-number sharing inside the application.
- Server-Sent Events (SSE) with polling fallback.
- Image attachments for job-site communication.
- AAC voice messages.
- Native Android voice calling.
- Native Android video calling using WebRTC.
- STUN-based peer-to-peer communication.
- Communication safety controls.

### 5. Crew & Team Management
- Individual worker registration.
- Crew/team registration.
- Crew-lead-based coordination.
- Team-based opportunities and quotations.
- Team allocation for construction requirements.

### 6. Admin Operations Portal
A dedicated web-based administration portal for managing platform operations.

- Operations monitoring.
- Customer and worker support.
- KYC and verification management.
- Content moderation.
- Dispute management.
- Administrative workflows.

---

## Application Architecture

Labourly follows a modular monolithic backend architecture with separate mobile and administrative applications.

```mermaid
flowchart TB
    subgraph Clients
        Mobile["Labourly Mobile App<br/>Expo / React Native"]
        Admin["Admin Portal<br/>React + Vite"]
    end

    subgraph Backend
        API["Spring Boot REST API<br/>Java 21"]
        Auth["Authentication & Authorization"]
        Jobs["Jobs & Bookings"]
        Discovery["Worker Discovery & Matching"]
        Chat["Chat & Communication"]
        Operations["Admin & Operations"]
    end

    DB[("PostgreSQL 17<br/>PostGIS")]
    Storage[("Supabase Private Storage")]
    RTC["WebRTC<br/>Voice & Video"]

    Mobile -->|"HTTPS / JWT / SSE"| API
    Admin -->|"HTTPS / JWT"| API

    API --> Auth
    API --> Jobs
    API --> Discovery
    API --> Chat
    API --> Operations

    API --> DB
    API --> Storage
    Mobile <-->|"Signaling / STUN / P2P"| Mobile
```

### Technology Stack

| Layer | Technologies |
|---|---|
| Mobile Application | Expo SDK 57, React Native 0.86, Expo Router, TypeScript 6 |
| Mobile UI | NativeWind |
| State Management | Zustand, TanStack Query |
| Validation | Zod |
| Native Android | Kotlin, Expo Modules API |
| Audio & Voice | MediaRecorder, MediaPlayer, AAC |
| Voice & Video Calling | WebRTC |
| Backend | Java 21, Spring Boot 3.5 |
| Security | Spring Security, JWT |
| Database | PostgreSQL 17, PostGIS |
| Database Migrations | Flyway |
| ORM | Spring Data JPA |
| Admin Portal | React 19, Vite, TypeScript, Tailwind CSS |
| Admin Testing | Vitest |
| Infrastructure | Render, Supabase |
| Mobile Builds | Expo EAS |
| Containerization | Docker, Docker Compose |
| CI/CD | GitHub Actions |
| Monitoring | UptimeRobot |

---

## Repository Structure

```text
Labourly/
│
├── .github/
│   ├── workflows/              # CI workflows
│   ├── Dependabot configuration
│   └── Issue & PR templates
│
├── mobile/                     # React Native application
│   ├── modules/                # Custom Android native modules
│   │   ├── labourly-audio/
│   │   ├── labourly-google/
│   │   ├── labourly-image-picker/
│   │   └── labourly-rtc/
│   ├── plugins/                # Expo config plugins
│   └── src/                    # Screens, components, APIs and hooks
│
├── backend/                    # Spring Boot backend
│   └── src/
│       ├── main/
│       └── test/
│
├── admin/                      # React admin portal
│
├── deployment/                 # Deployment configurations
│   ├── README.md
│   └── PRODUCTION_LAUNCH_RUNBOOK.md
│
├── docs/                       # Project documentation
│   ├── ARCHITECTURE.md
│   ├── API_DESIGN.md
│   ├── DATABASE.md
│   ├── LOCAL_DEVELOPMENT.md
│   ├── client/
│   ├── reference/
│   ├── verification/
│   └── archive/
│
├── scripts/                    # Development helper scripts
├── patches/                    # Build and test patches
│
├── compose.yaml
├── CONTRIBUTING.md
├── SECURITY.md
└── README.md
```

---

## Getting Started

Follow these instructions to run Labourly locally.

### Prerequisites

Make sure you have the following installed:

- Java 21
- Node.js 22+
- npm
- Docker
- Git

### 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd Labourly
```

### 2. Run the Backend

Navigate to the project root.

```bash
cp .env.example .env
```

Configure your local environment variables and database credentials.

Start the database and backend:

```bash
docker compose --profile app up --build
```

Backend health check:

```text
http://localhost:8080/actuator/health
```

### 3. Run the Mobile Application

```bash
cd mobile
npm ci
cp .env.example .env
npm start
```

**Important:** Custom Android native modules are used for Google Sign-In, image picking, audio messaging, and WebRTC calling. These features require a native development or preview build and are not supported by Expo Go.

### 4. Run the Admin Portal

```bash
cd admin
npm ci
cp .env.example .env
npm run dev
```

---

## Testing & Code Quality

Labourly uses automated testing and continuous integration to maintain code quality across its applications.

### Backend

```bash
./mvnw spotless:check test
```

Full verification, including Docker-based integration tests:

```bash
./mvnw -B -ntp verify
```

Windows:

```powershell
.\mvnw.cmd spotless:check test
```

### Mobile

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:dependencies
npx expo install --check
npx expo export --platform android --platform web
```

### Admin

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

### Current Test Coverage Structure

- Backend: 51 test files.
- Mobile: 55 Jest test suites.
- Admin: 6 test files.

GitHub Actions executes the configured quality checks on pushes and pull requests.

---

## Deployment & Project Status

**Current stage: Active pre-launch pilot**

Labourly has an operational backend, production database, private media storage, and Android preview builds.

| Component | Deployment Status |
|---|---|
| Backend API | Live on Render |
| PostgreSQL | Supabase PostgreSQL 17 |
| Spatial Database | PostGIS |
| Database Migrations | Flyway V1–V33 |
| Media Storage | Private Supabase Storage |
| Android Application | Expo EAS Preview APK |
| Admin Portal | React + Vite |
| Health Monitoring | UptimeRobot |
| CI/CD | GitHub Actions |

### Production Services

**Backend API**

https://labourly-api.onrender.com

Health endpoint:

https://labourly-api.onrender.com/actuator/health

**Infrastructure**
- Render for backend hosting.
- Supabase for PostgreSQL and private object storage.
- Expo EAS for Android application builds.
- UptimeRobot for API health monitoring.

### Remaining Pre-Launch Tasks

The following items are still pending before a public Google Play release:

- [ ] Configure TURN relay for reliable WebRTC connectivity across restrictive mobile networks.
- [ ] Enable push notifications.
- [x] Implement automated self-service in-app account deletion workflow (`POST /api/v1/account/delete` — CI verified after PR merge).
- [ ] Complete voice upload and WebRTC end-to-end physical-device verification.
- [ ] Configure Google Play App Signing.
- [ ] Move from free-tier hosting to always-on production infrastructure.
- [ ] Complete final security and release verification.
- [x] Select and add the root repository license (Proprietary — All Rights Reserved; see [LICENSE](LICENSE)).

The current WebRTC implementation uses STUN-based connectivity. TURN is required for reliable calling in networks where direct peer-to-peer connectivity is unavailable.

Push notifications are currently disabled, so closed-app incoming call notifications are not yet supported.

---

## Documentation

Detailed technical documentation is maintained separately.

| Document | Description |
|---|---|
| [docs/README.md](docs/README.md) | Documentation index |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture |
| [docs/API_DESIGN.md](docs/API_DESIGN.md) | API specifications |
| [docs/DATABASE.md](docs/DATABASE.md) | Database schema and migrations |
| [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md) | Local development setup |
| [deployment/README.md](deployment/README.md) | Deployment documentation |
| [deployment/PRODUCTION_LAUNCH_RUNBOOK.md](deployment/PRODUCTION_LAUNCH_RUNBOOK.md) | Production release procedure |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Solo development guide & local quality gates |
| [SECURITY.md](SECURITY.md) | Security controls and vulnerability reporting |

---

## Project Vision

Labourly is being developed with the goal of making construction and skilled-trades hiring more organized, accessible, and trustworthy.

The vision goes beyond simply finding a worker.

It is about creating a complete ecosystem where skilled professionals can discover opportunities, build teams, establish their reputation, and manage their work — while customers can hire with greater transparency and confidence.

**Built with the vision of transforming how India's construction workforce connects and works.**

---

## Author

**Bharath Raj B.**

Creator, Architect & Developer of Labourly.

This is an independently conceived and developed project, built from the ground up with a focus on solving real-world workforce discovery and construction-management challenges.

---

## License

Proprietary — All Rights Reserved. See [LICENSE](LICENSE) (`mobile/LICENSE` is Expo's template license for generated boilerplate).

---

*Labourly — Connecting Skills with Opportunities.*
