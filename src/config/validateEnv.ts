import { cleanEnv, makeValidator, port } from 'envalid';

import { str2Bool } from './utils';

const nonBlank = makeValidator<string>((value) => {
  if (!value.trim()) throw new Error('Must not be blank');

  return value;
});

const flag = makeValidator<boolean>((value) => {
  if (!/^(true|false|1|0)$/i.test(value)) {
    throw new Error('Expected true, false, 1, or 0');
  }

  return str2Bool(value);
});

const timeZone = makeValidator<string>((value) => {
  new Intl.DateTimeFormat('en-GB', { timeZone: value });

  return value;
});

const coreExchange = ['USER_OFFICE_CORE_EXCHANGE_NAME'];
const scicat = [
  ...coreExchange,
  'SCICAT_BASE_URL',
  'SCICAT_JWT',
  'USER_OFFICE_GRAPHQL_URL',
  'USER_OFFICE_JWT',
];
const synapse = [
  'SYNAPSE_SERVER_URL',
  'SYNAPSE_SERVER_NAME',
  'SYNAPSE_OAUTH_ISSUER',
  'SYNAPSE_SERVICE_USER',
  'SYNAPSE_SERVICE_PASSWORD',
];

const rabbitServices = {
  ENABLE_SCICAT_PROPOSAL_UPSERT: [
    ...scicat,
    'PROPOSAL_CREATION_QUEUE_NAME',
    'SCICAT_PROPOSAL_TRIGGERING_STATUSES',
  ],
  ENABLE_SCICAT_EXPERIMENT_UPSERT: [
    ...scicat,
    'EXPERIMENT_CREATION_QUEUE_NAME',
    'SCICAT_EXPERIMENT_TRIGGERING_STATUSES',
  ],
  ENABLE_SCICHAT_ROOM_CREATION: [
    ...coreExchange,
    ...synapse,
    'CHATROOM_CREATION_QUEUE_NAME',
    'SCICAT_PROPOSAL_TRIGGERING_STATUSES',
  ],
  ENABLE_PROPOSAL_FOLDERS_CREATION: [
    ...coreExchange,
    'FOLDER_CREATION_QUEUE_NAME',
    'PROPOSAL_FOLDERS_CREATION_COMMAND',
    'PROPOSAL_FOLDERS_CREATION_TRIGGERING_STATUSES',
  ],
  ENABLE_MOODLE_FOLDERS_CREATION: [
    'MOODLE_EXCHANGE_NAME',
    'MOODLE_FOLDER_CREATION_QUEUE_NAME',
    'MOODLE_FOLDERS_CREATION_COMMAND',
  ],
  ENABLE_ONE_IDENTITY_INTEGRATION: [
    ...coreExchange,
    'ONE_IDENTITY_INTEGRATION_QUEUE_NAME',
    'ONE_IDENTITY_APP_SERVER_URL',
    'ONE_IDENTITY_API_USER',
    'ONE_IDENTITY_API_PASSWORD',
    'ONE_IDENTITY_PROPOSAL_IDENT_ESET_TYPE',
  ],
  ENABLE_SYNC_VISA_PROPOSALS: [
    ...coreExchange,
    'VISA_QUEUE_NAME',
    'VISA_SYNCING_TRIGGERING_STATUSES',
    'VISA_DATABASE_URL',
  ],
};

const kafkaService = 'ENABLE_NICOS_TO_SCICHAT_MESSAGES';
const serviceFlags = [...Object.keys(rabbitServices), kafkaService];
const kafkaSecurity = {
  KAFKA_SASL_ENABLED: [
    'KAFKA_SASL_MECHANISM',
    'KAFKA_SASL_USERNAME',
    'KAFKA_SASL_PASSWORD',
  ],
  KAFKA_SSL_ENABLED: ['KAFKA_SSL_CA_FILE'],
};

function validateEnv(env: NodeJS.ProcessEnv = process.env) {
  const enabled = (key: string) => str2Bool(env[key]);
  const activeRabbitServices = Object.entries(rabbitServices).filter(([key]) =>
    enabled(key)
  );
  const required = new Set(activeRabbitServices.flatMap(([, keys]) => keys));
  const usesRabbit = activeRabbitServices.length > 0;
  const usesKafka = enabled(kafkaService);

  if (usesRabbit) {
    ['RABBITMQ_HOSTNAME', 'RABBITMQ_USERNAME', 'RABBITMQ_PASSWORD'].forEach(
      (key) => required.add(key)
    );
  }
  if (usesKafka) {
    [...synapse, 'KAFKA_CLIENTID', 'KAFKA_BROKERS', 'KAFKA_TOPIC'].forEach(
      (key) => required.add(key)
    );
    for (const [key, settings] of Object.entries(kafkaSecurity)) {
      if (enabled(key)) settings.forEach((setting) => required.add(setting));
    }
  }

  cleanEnv(
    env,
    {
      PORT: port({ default: 4010 }),
      TZ: timeZone({ default: undefined }),
      GRAYLOG_PORT: port({ default: undefined }),
      ...(usesRabbit && { RABBITMQ_PORT: port({ default: 5672 }) }),
      ...Object.fromEntries(
        [...serviceFlags, ...(usesKafka ? Object.keys(kafkaSecurity) : [])].map(
          (key) => [key, flag({ default: false })]
        )
      ),
      ...Object.fromEntries([...required].map((key) => [key, nonBlank()])),
    },
    {
      reporter: ({ errors }) => {
        const invalidKeys = Object.keys(errors);
        if (invalidKeys.length) {
          throw new Error(
            `Invalid connector environment (missing or invalid): ${invalidKeys.join(', ')}`
          );
        }
      },
    }
  );
}

export default validateEnv;
