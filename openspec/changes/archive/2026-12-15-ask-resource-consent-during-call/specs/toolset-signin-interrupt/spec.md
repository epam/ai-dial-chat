## MODIFIED Requirements

### Requirement: `ClientChannelProvider` owns subscription lifecycle and pending events

A `ClientChannelProvider` (React Context, `apps/chat/src/context/ClientChannelContext.tsx`, consumer hook `useClientChannel`) SHALL be mounted once inside `RequireAuth` in `apps/chat/src/AppRoot.tsx`, directly inside `GenerationProvider`, so it survives conversation route navigation. Its context value SHALL be wrapped in `useMemo`. It SHALL own:
- the current channel id (or none);
- the connection status;
- a `Map<eventId, PendingClientChannelEvent>` of pending events parsed from the SSE stream: `toolset/signin`, `external-service/signin` and `resource/consent` (see `resource-consent-interrupt`);
- the in-memory consent refusal memory, recorded through `rememberConsentRefusal(askingAppId)` on the context value;
- the **connection demand registry** that decides whether a subscription should exist at all (see `client-channel-demand-lifecycle`).

The consumer hook SHALL throw if used outside the provider, matching the `ThemeContext` reference pattern. Consumers that handle only sign-ins SHALL receive only sign-in events: the sign-in hook's input type (`PendingSigninEvent`) excludes the consent kind.

The demand registry SHALL remain internal to the provider: it SHALL NOT appear on `ClientChannelContextValue`, so consumers (`SigninInterruptDialog`, `Conversation` and `AppPreviewChat`) see no demand-related surface. Mounting the provider SHALL NOT itself create demand and SHALL NOT open a subscription. A pending consent event pins the channel open exactly like a pending sign-in event.

#### Scenario: Provider survives conversation navigation
- **WHEN** the user navigates from one conversation to another while a channel subscription is active
- **THEN** the subscription, any pending signin or consent events, the refusal memory and any outstanding demand remain intact, unaffected by the route change

#### Scenario: Consumer used outside provider
- **WHEN** `useClientChannel` is called from a component not wrapped by `ClientChannelProvider`
- **THEN** it throws a clear error identifying the missing provider

#### Scenario: Mounting the provider opens no subscription
- **WHEN** `ClientChannelProvider` mounts with the flag enabled on a streaming-capable route
- **THEN** it holds no subscription and no demand until a completion is requested

#### Scenario: A pending consent question keeps the channel open
- **WHEN** a generation settles while a consent row is still pending
- **THEN** the channel stays subscribed until the row is answered, as it does for a pending sign-in event
