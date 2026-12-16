# Connector
The connector connects other services through the message queue

# Requirements
This service requires node >=22.0.0

## Getting started

To be able to start the connector locally you will need to:

1. Install all needed dependencies with `npm install`
2. Copy the missing matrix-js dependency `npm run fix-olm-dependency`
3. Start the application using the command `npm run start`

### Service configuration

Only configure the services enabled in your deployment. `ENABLE_*` flags
default to off; use `true`/`1` or `false`/`0` (case-insensitive).

- RabbitMQ services share `RABBITMQ_HOSTNAME`, `RABBITMQ_USERNAME`, and
  `RABBITMQ_PASSWORD`. `RABBITMQ_PORT` defaults to `5672`. Core queues also need
  `USER_OFFICE_CORE_EXCHANGE_NAME`; Moodle uses `MOODLE_EXCHANGE_NAME` instead.
- A VISA-only deployment also needs `VISA_QUEUE_NAME`,
  `VISA_SYNCING_TRIGGERING_STATUSES`, and `VISA_DATABASE_URL`. It does not need
  SciCat or User Office API credentials.
- The NICOS-to-SciChat service uses Kafka and Synapse, not RabbitMQ. Kafka SASL
  and TLS settings are required only when their respective switches are on.

See [sample.env](./sample.env) for example values. Startup reports missing or
invalid settings by name before opening listeners or connecting to brokers.
