# Datalake Secure Offline Face Auth

An Expo-based React Native hackathon prototype for secure offline facial authentication and liveness detection in remote locations.

## What this prototype covers

- Offline-first mobile UI for Android and iOS.
- Enrollment, verification, and queue-based sync/purge flow.
- Liveness challenge workflow using blink, smile, and head-turn checks.
- Local persistence with AsyncStorage.
- A pluggable model adapter so the lightweight face engine can be swapped for a production on-device inference stack.

## Run locally

```bash
npm install
npm start
```

## Notes

- The current implementation demonstrates the product flow and offline control plane.
- For a production demo, replace the identity scoring adapter with an on-device face embedding model and wire the sync action to your AWS endpoint.
