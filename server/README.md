# DolceForte Server API

This is the GraphQL API server for the DolceForte application, built with Node.js, Express, TypeScript, Apollo Server, and Prisma.

## Getting Started

### Prerequisites

- Node.js 22+
- MySQL database
- Docker (for local database)

### Installation

1. Install dependencies:

    ```bash
    npm install
    ```

2. Set up environment variables:
   Copy `.env` and update with your database credentials.

3. Generate Prisma client:

    ```bash
    npm run prisma:generate
    ```

4. Run database migrations:
    ```bash
    npm run prisma:migrate
    ```

### Running the Server

- Development: `npm run dev`
- Production: `npm run build && npm start`

Server runs on `http://localhost:5000`

## GraphQL API

### Endpoint

- GraphQL Playground: `http://localhost:5000/graphql`

### Customer communication

- Customers create a thread with `startConversation`; `orderId` and `productId`
  are optional. A linked order must belong to that customer and location, and a
  linked product must belong to the location's company.
- Staff can start a thread with `createConversation`. Both sides use
  `sendMessage`; `conversations(locationId)` is staff-scoped, while
  `conversations()` returns the signed-in customer's threads.
- `conversationsForOrder(orderId)` is staff-scoped and returns that order's
  threads in chronological order.
- `markConversationRead` stores a per-participant read cursor, and
  `closeConversation` closes a thread.
- New messages trigger best-effort web-push and email notifications. Customer
  messages link staff to the order when one is attached, otherwise to
  `/tool/Conversations/<conversationId>`; staff replies link customers to
  `/customer/Conversations/<conversationId>`. Set `ORIGIN_CLIENT_URL` for
  absolute links in notification emails.
- Password recovery emails include a temporary token and a link to create a
  new password. Tokens are single-use and expire after one hour; set
  `ORIGIN_CLIENT_URL` and the SMTP settings to enable recovery emails.
- Staff with manager or administrator access create and send a
  `BroadcastCampaign`. Only users opted into that location receive it.
  Customers manage that preference with `setLocationMarketingConsent` and
  read delivered campaigns through `myBroadcasts`.
- Broadcasts are stored in the in-app inbox. Web-push delivery is attempted for
  recipients with a push subscription; `BroadcastRecipient.pushStatus` reports
  its result.

The Prisma migration must be applied before using these operations:

```bash
npm run prisma:migrate
```

#### Example query

```graphql
query {
    hello
}
```

Response:

```json
{
    "data": {
        "hello": "DolceForte API"
    }
}
```

## Database

Uses Prisma ORM with MySQL.

- View database: `npm run prisma:studio`
- Schema file: `prisma/schema.prisma`

## Development

- Format code: `npm run format`
- Run tests: `npm test`
- Lint: `npm run lint`
- Release: `npm run release` (semantic versioning)

## Docker

To run with Docker Compose:

```bash
docker-compose up --build
```

Includes MySQL database service.

## Environment Variables

- `PORT` - Server port (default: 5000)
- `DATABASE_URL` - MySQL connection string
- `ORIGIN_CLIENT_URL` - Public client origin used in email notification links

## Contributing

1. Use conventional commits
2. Run tests before committing
3. Format code with Prettier
