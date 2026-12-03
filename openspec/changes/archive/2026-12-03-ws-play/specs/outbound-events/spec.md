# Spec Delta

## MODIFIED Requirements

### Requirement: WebSocket is outbound only
Clients connected to `/events` MUST have their text and binary payloads ignored. A payload on `/events` MUST NOT change robot state. Closing the socket and WebSocket ping/pong MUST still work.

#### Scenario: Client text is not a command
- **WHEN** a client connected to `/events` sends a text frame
- **THEN** the device does not change animation, settings, or playback, and the socket stays open
