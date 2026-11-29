# Project Specification: Favorite Order App

## Summary
Favorite Order App is a mobile-first app for sharing our favorite restaurant orders with friends and family. Users can save the orders they love at their favorite restaurants and share them so others know exactly what to get. The app is designed with Ionic.

## Goals
- Make it easy to record a favorite order at a restaurant.
- Let friends and family browse and discover each other's favorite orders.
- Provide a fast, touch-friendly experience on mobile devices first, with graceful scaling to larger screens.

## Requirements
### Functional Requirements
- Create, edit, and delete a favorite restaurant order (restaurant, items, customizations, notes).
- Orders are sub-items of restaurants: each restaurant can have multiple orders, and each order can be modified individually without changing the restaurant.
- When adding an order, the user selects an existing restaurant (administrator-owned or their own) or creates a new restaurant at that time.
- Restaurants are either administrator-owned or user-created. Administrator-owned restaurants are pre-populated, available to all users, and not editable (renamed or removed) by users. User-created restaurants are visible only to their creator.
- The restaurant field in the add-order flow auto-fills as the user types, suggesting administrator-owned and the user's own restaurants. Typing a name without picking a suggestion creates a new user-created restaurant.
- The customization field (remove, add, substitute) auto-fills from an administrator-maintained list of common toppings; free text is still allowed.
- Each order has a list of order items, each with a quantity (default 1).
- Each order item can be customized with removals, additions, and substitutions (for example, a Hamburger with No Lettuce, add Onions, Mayonnaise instead of Ketchup).
- Share orders with friends and family.
- Browse and view orders shared by others.
- See a list of restaurants that we have recorded favorite orders at.
- Restaurant list shows each restaurant's name, order count, and the items of its default order; it can be searched by restaurant name or item name and sorted (most recently updated first by default, or A–Z).
- Restaurants stay in the list as empty entries when their last order is removed, until the user removes them; removing a restaurant with orders requires confirmation.
- Users can mark one order per restaurant as its default order. A lone order is the default; if the default is deleted, the most recently updated remaining order becomes the default.
- An order has an optional name and must have at least one item; item quantity is at least 1 with no upper limit.
- Users can rename a restaurant they created (its orders stay attached); administrator-owned restaurants cannot be renamed. Orders cannot be moved to another restaurant in v1.
- Restaurants are created only while adding an order. There is no "Add a restaurant" button anywhere in the app.
- No order history or versioning at this time; only the last-updated time is kept.
- Shared orders from friends appear in a separate Shared tab, not in the restaurant list.
- Add, remove, and update the favorite orders at each restaurant.
- Text our order to a friend from a single button click, choosing the contact with the OS contact picker; copy an order or share link to the clipboard.
- Invite friends by picking a contact and sending an invite link (no contact data is uploaded to the server).
- Show a share link as a QR code and scan QR codes in the app.
- Optional biometric unlock on resume (opt-in, falls back to device passcode, then password).
- Account creation and user sign-up experience.
- Authentication gate: no application functionality or API call is available until the user has authenticated. On first startup the app shows only sign-in or registration; share links also require sign-in and resume after it.
- Sessions: the access token lasts 1 hour and the refresh token 2 weeks. A stored session is restored on app load; an expired access token is silently refreshed; if both have expired or the refresh is rejected, the user is shown sign-in. Resume from the background applies the same check.
- Offline for signed-in users: a persistent "Operating offline" banner is shown and the app keeps working with cached data. On reconnect the token expiry is checked as on resume (refresh, sign-in prompt, or hide the banner). Sign-up and sign-in need a connection; sign-out works offline.
- Share an order with another user in the app (primary feature).
- Friends system: users search by email or phone, send, cancel, accept, or decline friend requests (declines are silent), and can remove friends. Removing a friend revokes their access to shared orders; saved copies remain. Friend requests and acceptances trigger push notifications.
- Direct sharing is only with accepted friends; multiple friends can be selected, and already-shared friends are marked. Recipients get a push notification, see the owner's latest version (deleted orders disappear), and can save a copy (restaurant matched by name or newly created). Owners can unshare.
- Share links: the owner generates a link with an owner-chosen expiry (or none). It is reusable by anyone signed in, grants read-only access without friendship, and openers can save the order. Without the app, the opener is sent to the app store or PWA and the link resumes. Non-friend openers are prompted to send a friend request; if the owner declines, the order is removed from the opener's Shared tab, and if the prompt is skipped it stays. The owner sees who opened the link and can disable it or remove individual openers. Expired or disabled links show a no-longer-valid message. Unfriending an opener revokes their access.
- Orders are private by default and visible only to the owner until shared.
- User-created restaurants are entered manually by the user (no external places lookup).
- Administrator-owned restaurants and the common toppings list are managed by the administrator, outside the user-facing app.
- Refresh on entry: the restaurant list and the restaurant's orders page (order list) reload their data every time the user enters or returns to the page (first entry, back navigation, switching tabs, returning from add, edit or remove flows). A refresh keeps the current search text and sort choice.
- Pull to refresh: every list page (restaurant list, restaurant orders list, Shared orders list, friends list) supports pull-to-refresh so the user can reload on demand.
- A failed refresh keeps the previous content visible and shows an error message. A refresh while offline keeps the cached data and shows a message that a connection is needed.

### Non-Functional Requirements
- Mobile-first design: layouts and interactions are designed for phones first.
- Built with Ionic components for a consistent, native-feeling UI.
- Confirmation screens (e.g. removing an order or a restaurant) use the Ionic `ion-alert` component, with a Cancel button and a clearly labeled confirming action.
- Success and failure messages (e.g. an order saved, removed or shared, or an action that failed) are shown with the Ionic `ion-alert` component.
- Responsive, with acceptable layout on tablet and desktop.
- Fast load times and smooth navigation.
- Offline support: saved and shared orders are cached and viewable offline (read-only); creating, editing, deleting, and sharing require a connection.
- Platforms: iOS, Android, and a PWA.
- While offline, the "add order" button is disabled with a message explaining a connection is needed.
- The restaurant list is sized for up to roughly 100 restaurants; no special large-list handling.
- Refreshed data is shown without blocking the UI; the previous content stays visible while a refresh runs.
- The client API base URL is configurable per environment, with separate development and production configuration files.

## Features
- **Share an Order with Another User (Primary Feature)**: Share a favorite order directly with another user in the app so they can view it and save it to their own orders.
- **Restaurant List**: See a list of restaurants that we have recorded favorite orders at, with order count, default-order preview, search and sort.
- **Manage Favorite Orders**: Add, remove, and update the favorite orders at each restaurant, and mark one as the default.
- **Text an Order**: Text our order to a friend from a single button click.
- **Account Creation and Sign Up**: A simple account creation and user sign-up experience; the whole app is gated behind authentication, with persistent sessions and an offline banner.

## Constraints
- Must use Ionic as the UI framework.
- Must be designed mobile first.
- Must use Vue with Ionic Vue.
- Must use CapacitorJS for mobile native features (e.g. SMS/text composer, push notifications, network status, app lifecycle/resume, secure storage, share sheet, deep links).
- Must use a Node.js server with a PostgreSQL database as the backend.
- The backend (`server/`) must use NestJS (with TypeScript) to implement the REST API.
- No third-party places/restaurant API.
- No "Add a restaurant" buttons; restaurants are only added when a user creates an order.
- No order history or versioning at this time.
- Direct sharing is limited to accepted friends; share links are the exception.

## User Flows
- View restaurants: open app -> see list of restaurants with order counts and default-order previews -> search or sort -> select a restaurant to see its orders.
- Remove a restaurant: open restaurant list -> remove a restaurant -> confirm if it still has orders.
- Manage orders at a restaurant: open restaurant -> add, update, or remove an order -> save.
- Text an order: open an order -> tap the text button -> choose a contact -> message is prepared and sent.
- Sign up: open app -> create account -> land on restaurant list.
- Return to the app: open app -> stored session restored (silent refresh if the access token expired) -> restaurant list; if both tokens expired -> sign-in.
- Go offline: signed-in user loses connection -> "Operating offline" banner, cached use continues -> connection returns -> expiry check -> refresh, sign-in, or banner hidden.
- Add a favorite order: open app -> tap add -> type a restaurant and pick an auto-fill suggestion (administrator-owned or own) or keep the typed name as a new one -> add order items (quantity defaults to 1) and customize each item (remove, add, substitute, with common-toppings auto-fill) -> save.
- Share an order: open an order -> tap share -> choose friends or a share link.
- Share an order with app users: open an order -> tap share -> select one or more friends -> order appears in their shared orders and they get a push notification.
- Share via link: open an order -> tap share -> generate link (choose expiry) -> opener signs in and opens it -> gets read-only access -> is prompted to become friends.
- Add a friend: open friends -> search by email or phone -> send request -> they accept or decline -> if accepted, they can share orders with each other.
- Browse shared orders: open feed -> select a restaurant or person -> view order details.
- Refresh a list: enter or return to a list page (the list reloads automatically) -> or pull down on the list -> the content reloads; if it fails or the device is offline, the previous content stays and a message is shown.

## Technical Decisions
- UI framework: Ionic (mobile-first components and navigation).
- Frontend: Vue (Ionic Vue) with TypeScript.
- Dialogs: `ion-alert` is the standard component for confirmations and success/failure messages.
- Native layer: CapacitorJS is required for iOS and Android builds and for all mobile native features (via Capacitor plugins, with web fallbacks for the PWA), plus a PWA.
- Backend: NestJS (TypeScript) REST API server (`server/`) on Node.js (22.13+), using TypeORM (`@nestjs/typeorm`, on top of the `pg` driver) for the connection, transactions and migrations, with queries written as parameterized SQL. The API is organized into NestJS modules (auth and users; restaurants, orders and toppings; sharing for shares and share links; friends) with controllers for REST routes, injectable services for business logic, and guards for authentication and access control. Request bodies are validated by shared validation helpers in the controllers, which return 400 responses with user-facing error messages through a global exception filter. Responses are JSON over HTTP.
- Database: a PostgreSQL database (connection configured through local environment variables loaded from `server/.env`: `PG_HOST`, `PG_PORT`, `PG_DATABASE`, `PG_USER`, `PG_PASS` and `PG_SCHEMA` (the file holds credentials and must not be committed); schema `PG_SCHEMA` created on start if missing and managed with TypeORM migrations) with tables for users, sessions, restaurants (administrator-owned with no user owner, or user-created), orders (belonging to a restaurant), order items (belonging to an order, with a quantity defaulting to 1), order item customizations (remove, add, or substitute), a common toppings list, friendships, and order shares.
- Auth: email/password accounts with scrypt-hashed passwords; sign-in returns a 1-hour access token (sent in the `Authorization` header) and an opaque 14-day refresh token stored hashed server-side and rotated on each use via `POST /auth/refresh`; sign-out revokes it. The client stores both tokens with their expiry, retries once after a 401 with a single-flight refresh, and a central auth service gates routes.
- Connectivity: `navigator.onLine` plus `online`/`offline` events confirmed by a failed request; an Ionic offline banner is shown at the app shell.
- Access control: enforced in the API so users only see administrator-owned restaurants, their own restaurants and orders, plus orders shared with them by accepted friends; shared orders are read-only for recipients. Users cannot rename or remove administrator-owned restaurants.
- Client configuration: the app reaches the API at the `VITE_API_URL` base URL, centralized in the client config module. Vite loads `client/.env.development` for development and `client/.env.production` for production builds; each file can grow to hold additional environment-specific client settings. Development defaults to `http://localhost:3000`; production uses the deployed API URL. Environment-specific `.local` files can override these values and are not committed.
- Privacy: orders are private by default; sharing creates an explicit share record.
- Friends: a friends table with pending/accepted status gates direct sharing; share links use separate link records with expiry and opener tracking.
- Restaurants: administrator-owned (pre-populated) or user-created free-text entries, with no external API; the add-order field auto-fills from both. Different spellings are kept as separate entries (a user-created restaurant may share a name with an administrator-owned one) and restaurants persist independently of their orders.
- Toppings: an administrator-maintained list of common toppings served to the client for customization auto-fill; suggestions only, free text allowed.
- Offline: read-only local cache of saved and shared orders in SQLite (`@capacitor-community/sqlite`, IndexedDB on the PWA), wiped on sign-out and not encrypted in v1; writes require connectivity.
- Native polish: status bar, splash screen and keyboard plugins follow the system light/dark theme.
- Text an order: native SMS composer via a CapacitorJS plugin (with the `sms:` scheme as the PWA/web fallback).

## UI/UX Overview
- Bottom tab or menu navigation suited to one-handed mobile use.
- Confirmations and success/failure messages are presented as `ion-alert` dialogs rather than inline buttons or text.
- List/card views of restaurants with name, order count, and default-order items; empty restaurants show a prompt to add an order.
- Search field and sort option on the restaurant list.
- Pull-to-refresh (Ionic refresher) on all list pages: restaurant list, restaurant orders list, Shared orders list and friends list.
- Tabs include a separate Shared tab for orders from friends.
- Friends is a primary tab (Restaurants, Shared, Friends, Profile), not nested under Profile.
- Prominent "add order" action button; no "Add a restaurant" button.
- Restaurant auto-fill in the add-order form and common-toppings auto-fill on item customizations.
- Simple order detail view with a share action that opens a sharing-options modal (`ion-modal`).
