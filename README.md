# TraumaBridge AI

### The right information. The right responders. The right trauma care.

**TraumaBridge AI** is an AI-assisted emergency handover and trauma-care readiness matching platform designed to address critical information gaps following road accidents.

Built for **Theme 3 – Emergency Care that Saves Crash Victims** at the **IIT Madras Road Safety Innovation Challenge & Hackathon 2027**, the platform converts unstructured crash reports into structured emergency handover information and helps identify suitable trauma-care facilities based on their capabilities and simulated availability.

## 1. The Problem

After a road accident, emergency response can be affected by fragmented information, incomplete incident reports and difficulty identifying an appropriate healthcare facility.

Finding the nearest hospital alone may not be sufficient. The facility must also have the relevant trauma-care capabilities to handle the reported situation.

TraumaBridge AI addresses this gap by connecting structured incident information with explainable facility-readiness matching.

## 2. Our Solution

TraumaBridge AI provides an integrated workflow for emergency incident documentation and trauma-care readiness matching.

Key features include:

- **AI-powered incident extraction:** Converts natural-language crash descriptions into structured incident information using Gemini.
- **Structured emergency handover:** Organises reported details, including injuries, incident location and other relevant information.
- **Missing-information identification:** Highlights unknown or unreported details instead of assuming information that was not provided.
- **Human verification:** Allows reported information to be reviewed and verified before it is treated as confirmed.
- **Trauma-care facility matching:** Compares facility capabilities, simulated availability and distance.
- **Explainable recommendations:** Displays matching information to help users understand why a facility is recommended.
- **Interactive facility map:** Uses OpenStreetMap to visualise incident and facility locations.
- **Evaluation Lab:** Supports testing of incident extraction and facility-matching scenarios.

## 3. How It Works

1. **Incident Reporting:** The user enters a natural-language description of the road accident.
2. **AI Information Extraction:** Gemini processes the description and extracts structured incident details.
3. **Information Review:** The system separates reported information from missing or unknown details.
4. **Human Verification:** The extracted information can be reviewed and verified.
5. **Facility Matching:** A deterministic matching engine evaluates available facility capabilities, simulated availability and distance.
6. **Recommendation Display:** The dashboard presents matching results and facility locations to support emergency handover.

## 4. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript |
| Backend | Node.js, Express.js |
| AI Integration | Google Gemini API |
| Maps | OpenStreetMap |
| Data Validation | Zod |
| Storage | Local JSON file-based storage |
| Testing | Automated backend and evaluation tests |
| Build Tools | Vite, npm |

### System Architecture

The frontend communicates with the Node.js/Express backend through API endpoints. The backend handles incident processing, server-side Gemini integration, validation, persistence and facility matching.

The AI extraction component structures information from incident descriptions, while the deterministic matching engine evaluates facility suitability using defined matching criteria.

## 5. Data and Components

The current prototype includes:

- Eight simulated trauma-care facilities.
- Simulated facility capabilities and availability.
- Sample road accident scenarios for evaluation.
- AI-based incident information extraction.
- Deterministic facility-readiness matching.
- Local JSON-based incident persistence.

**Important:** All facility records, availability information, capacities and evaluation scenarios are simulated for prototype demonstration. The application does not access live hospital capacity or ambulance availability.

## 6. Testing and Evaluation

The prototype has undergone functional, backend and evaluation testing.

| Evaluation | Result |
|---|---:|
| Automated tests | 15/15 passed |
| Deterministic evaluation checks | 8/8 passed |
| Simulated AI evaluation scenarios | 6/6 passed |

Additional validation included:

- Backend health and production-build checks.
- Incident persistence across server restarts.
- Input validation and error handling.
- Duplicate incident submission prevention.
- Facility matching and map consistency.
- API rate limiting and protected destructive operations.

Gemini response latency varied across tested scenarios, approximately 2.5–17.8 seconds.

These results represent prototype testing and do not establish clinical effectiveness or real-world emergency response improvements.

## 7. Safety, Limitations and Future Scope

TraumaBridge AI is an experimental decision-support prototype.

It does not provide medical diagnosis, replace clinical triage, dispatch ambulances or guarantee hospital admission. Facility recommendations are based on simulated information and must not be treated as real-time medical guidance.

Before real-world deployment, the system would require:

- Integration with verified hospital and emergency-service systems.
- Reliable real-time facility-capacity information.
- Secure authentication and role-based access control.
- Managed database infrastructure and appropriate data-retention policies.
- Privacy, security and regulatory assessments.
- Clinical and emergency-workflow validation with qualified professionals.
- Pilot testing with relevant healthcare and emergency-response stakeholders.

The proposed initial pilot geography is Chennai and surrounding districts, Tamil Nadu, subject to institutional collaboration and validation.

## 8. Setup and Installation

### Prerequisites

- Node.js 20 or later.
- npm.
- Google Gemini API key.

### Installation

Clone the repository:

```bash
git clone https://github.com/sudharshini0212/TraumaBridge-AI.git
cd TraumaBridge-AI
```

Install dependencies:

```bash
npm install
```

Configure the environment variables using the provided example:

```bash
cp .env.example .env
```

Add your Gemini API key to the appropriate environment variable in `.env`, following the names documented in `.env.example`.

Start the application using the available project scripts:

```bash
npm run dev
```

For production, use the build and start scripts defined in `package.json`.

**Never commit `.env` or expose API keys in the repository.**

## 9. Repository Structure

```text
TraumaBridge-AI/
├── src/                 # Frontend application
├── server/              # Backend services and APIs
├── tests/               # Automated tests
├── .env.example         # Environment configuration template
├── .gitignore
├── README.md
└── package.json
```

## 10. Project Links

- **GitHub Repository:** https://github.com/sudharshini0212/TraumaBridge-AI
- **Live Demo:** To be added.
- **Demo Video:** To be added.
- **Pitch Deck:** To be added.

## 11. Team

**Team Name: Byte Blisters**

| Team Member |
|---|
| Sudharshini V |
| Siva Deepak J |
| Ramya S |

### Team Contributions

Individual contributions will be documented by the team members in the final submission.

---

**Built for the IIT Madras Road Safety Innovation Challenge & Hackathon 2027**

*Theme 3 – Emergency Care that Saves Crash Victims*

**TraumaBridge AI – The right information. The right responders. The right trauma care.**
