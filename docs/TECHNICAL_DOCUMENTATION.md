# Technical Documentation

## 1. Objective

Build a mobile-based secure offline facial recognition and liveness detection system for remote locations that can be integrated into the Datalake 3.0 React Native app.

## 2. Architecture Overview

The prototype is organized around four offline capabilities:

1. Enrollment screen to register a trusted profile locally.
2. Verification screen with offline liveness challenges.
3. Persistent local queue for auth events.
4. Sync and purge flow to hand data off to the server when connectivity returns.

## 3. Model Strategy

This prototype uses a lightweight pluggable identity scoring adapter. The production integration point is intentionally isolated so the project can be swapped to:

- On-device face embedding inference.
- Face template comparison on mobile.
- Anti-spoof checks from frame sequences.

That keeps the UI and offline workflow stable while the ML stack is upgraded.

## 4. Offline Liveness Checks

The workflow requires three live actions before verification succeeds:

- Blink twice.
- Smile naturally.
- Turn the head slightly.

This prevents simple photo and screen replay attacks at the prototype level.

## 5. Sync and Purge

Queued records are stored locally until network connectivity is restored. After sync:

- Events are sent to the integration endpoint.
- Local pending records are cleared from the device.

This aligns with the zero-network zone requirement and reduces data retention risk.

## 6. Performance Targets

Target values for the final AI integration:

- Model size under 20 MB.
- Recognition and liveness under 1 second.
- Android 8.0+ and iOS 12+ support.
- Mid-range 3 GB RAM devices.

## 7. Integration Steps for Datalake 3.0

1. Replace the identity scoring function with your on-device face embedding model.
2. Keep the local queue interface unchanged.
3. Connect sync to the AWS ingestion endpoint.
4. Purge the device queue after successful server confirmation.

## 8. Source Code Map

- [App.tsx](../App.tsx)
- [README.md](../README.md)
