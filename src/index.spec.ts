import validateEnv from './config/validateEnv';

const mockListen = jest.fn();
const mockRabbitSetup = jest.fn().mockResolvedValue(undefined);
const mockBind = jest.fn().mockResolvedValue(undefined);
const mockListenOn = jest.fn();
const mockKafkaSetup = jest.fn().mockResolvedValue(undefined);
const mockConsume = jest.fn();
const mockLogin = jest.fn().mockResolvedValue(undefined);

jest.mock('dotenv', () => ({ config: jest.fn() }));
jest.mock('express', () =>
  jest.fn(() => ({ use: jest.fn().mockReturnThis(), listen: mockListen }))
);
jest.mock('@user-office-software/duo-logger');
jest.mock('./middlewares/metrics/metrics', () => jest.fn());
jest.mock('./middlewares/healthCheck', () => jest.fn());
jest.mock('./middlewares/readinessCheck', () => jest.fn());
jest.mock('@user-office-software/duo-message-broker', () => ({
  RabbitMQMessageBroker: jest.fn(() => ({
    setup: mockRabbitSetup,
    addQueueToExchangeBinding: mockBind,
    listenOn: mockListenOn,
  })),
}));
jest.mock('./queue/consumers/KafkaConsumer', () =>
  jest.fn(() => ({ setup: mockKafkaSetup, consume: mockConsume }))
);
jest.mock('matrix-js-sdk', () => ({
  createClient: jest.fn(() => ({ loginWithPassword: mockLogin })),
}));

const rabbit = {
  RABBITMQ_HOSTNAME: 'rabbit.test',
  RABBITMQ_USERNAME: 'test',
  RABBITMQ_PASSWORD: 'test-password',
};
const core = { USER_OFFICE_CORE_EXCHANGE_NAME: 'core' };
const scicat = {
  ...rabbit,
  ...core,
  SCICAT_BASE_URL: 'https://scicat.test',
  SCICAT_JWT: `header.${Buffer.from('{"username":"test"}').toString('base64url')}.signature`,
  USER_OFFICE_GRAPHQL_URL: 'https://user-office.test/graphql',
  USER_OFFICE_JWT: 'test-token',
};
const synapse = {
  SYNAPSE_SERVER_URL: 'https://synapse.test',
  SYNAPSE_SERVER_NAME: 'synapse.test',
  SYNAPSE_OAUTH_ISSUER: 'https://identity.test',
  SYNAPSE_SERVICE_USER: 'bot',
  SYNAPSE_SERVICE_PASSWORD: 'test-password',
};

interface Profile {
  flag: string;
  required: Record<string, string>;
  binding?: [string, string];
}

const profiles: Profile[] = [
  {
    flag: 'ENABLE_SCICAT_PROPOSAL_UPSERT',
    required: {
      ...scicat,
      PROPOSAL_CREATION_QUEUE_NAME: 'proposals',
      SCICAT_PROPOSAL_TRIGGERING_STATUSES: 'ALLOCATED',
    },
    binding: ['proposals', 'core'],
  },
  {
    flag: 'ENABLE_SCICAT_EXPERIMENT_UPSERT',
    required: {
      ...scicat,
      EXPERIMENT_CREATION_QUEUE_NAME: 'experiments',
      SCICAT_EXPERIMENT_TRIGGERING_STATUSES: 'ACTIVE',
    },
    binding: ['experiments', 'core'],
  },
  {
    flag: 'ENABLE_SCICHAT_ROOM_CREATION',
    required: {
      ...rabbit,
      ...core,
      ...synapse,
      CHATROOM_CREATION_QUEUE_NAME: 'chatrooms',
      SCICAT_PROPOSAL_TRIGGERING_STATUSES: 'ALLOCATED',
    },
    binding: ['chatrooms', 'core'],
  },
  {
    flag: 'ENABLE_NICOS_TO_SCICHAT_MESSAGES',
    required: {
      ...synapse,
      KAFKA_CLIENTID: 'nicos',
      KAFKA_BROKERS: 'kafka.test:9092',
      KAFKA_TOPIC: 'messages',
    },
  },
  {
    flag: 'ENABLE_PROPOSAL_FOLDERS_CREATION',
    required: {
      ...rabbit,
      ...core,
      FOLDER_CREATION_QUEUE_NAME: 'folders',
      PROPOSAL_FOLDERS_CREATION_COMMAND: '/usr/bin/true',
      PROPOSAL_FOLDERS_CREATION_TRIGGERING_STATUSES: 'ALLOCATED',
    },
    binding: ['folders', 'core'],
  },
  {
    flag: 'ENABLE_MOODLE_FOLDERS_CREATION',
    required: {
      ...rabbit,
      MOODLE_EXCHANGE_NAME: 'moodle',
      MOODLE_FOLDER_CREATION_QUEUE_NAME: 'moodle-folders',
      MOODLE_FOLDERS_CREATION_COMMAND: '/usr/bin/true',
    },
    binding: ['moodle-folders', 'moodle'],
  },
  {
    flag: 'ENABLE_ONE_IDENTITY_INTEGRATION',
    required: {
      ...rabbit,
      ...core,
      ONE_IDENTITY_INTEGRATION_QUEUE_NAME: 'one-identity',
      ONE_IDENTITY_APP_SERVER_URL: 'https://one-identity.test',
      ONE_IDENTITY_API_USER: 'test',
      ONE_IDENTITY_API_PASSWORD: 'test-password',
      ONE_IDENTITY_PROPOSAL_IDENT_ESET_TYPE: 'proposal',
    },
    binding: ['one-identity', 'core'],
  },
  {
    flag: 'ENABLE_SYNC_VISA_PROPOSALS',
    required: {
      ...rabbit,
      ...core,
      VISA_QUEUE_NAME: 'visa',
      VISA_SYNCING_TRIGGERING_STATUSES: 'ALLOCATED',
      VISA_DATABASE_URL: 'postgres://test:test@postgres.test/visa',
    },
    binding: ['visa', 'core'],
  },
];

const disabledFlags = Object.fromEntries(
  profiles.map(({ flag }) => [flag, 'false'])
);
const invalidEnv = 'Invalid connector environment (missing or invalid): ';

describe('startup environment', () => {
  const originalEnv = process.env;
  let originalListeners: NodeJS.UncaughtExceptionListener[];

  beforeEach(() => {
    originalListeners = process.listeners('uncaughtException');
    process.env = { NODE_ENV: 'production' };
  });

  afterEach(() => {
    process.env = originalEnv;
    for (const listener of process.listeners('uncaughtException')) {
      if (!originalListeners.includes(listener)) {
        process.removeListener('uncaughtException', listener);
      }
    }
  });

  const start = () => jest.isolateModules(() => require('./index'));
  const settleStartup = () => new Promise<void>((done) => setImmediate(done));

  it.each(profiles)(
    'starts $flag with only its required settings',
    async ({ flag, required, binding }) => {
      Object.assign(process.env, required, { [flag]: 'true' });
      if (flag === 'ENABLE_SYNC_VISA_PROPOSALS') {
        // Reproduce the deployment where both SciCat switches were explicitly off.
        process.env.ENABLE_SCICAT_PROPOSAL_UPSERT = 'false';
        process.env.ENABLE_SCICAT_EXPERIMENT_UPSERT = 'FALSE';
      }
      if (!binding) {
        process.env.KAFKA_SASL_ENABLED = 'false';
        process.env.KAFKA_SSL_ENABLED = '0';
      }

      start();
      await settleStartup();

      expect(mockListen).toHaveBeenCalledWith(4010);
      const bindings = binding ? [binding] : [];
      const subscriptions = bindings.map(([queue]) => [
        queue,
        expect.any(Function),
        expect.any(Object),
      ]);
      const kafkaSetups = binding
        ? []
        : [[{ clientId: 'nicos', brokers: ['kafka.test:9092'] }]];
      const kafkaCallback = expect.any(Function);
      const kafkaSubscriptions = binding
        ? []
        : [['nicos', { topics: ['messages'] }, { eachMessage: kafkaCallback }]];

      expect(mockRabbitSetup).toHaveBeenCalledTimes(bindings.length);
      expect(mockBind.mock.calls).toEqual(bindings);
      expect(mockListenOn.mock.calls).toEqual(subscriptions);
      expect(mockKafkaSetup.mock.calls).toEqual(kafkaSetups);
      expect(mockConsume.mock.calls).toEqual(kafkaSubscriptions);
    }
  );

  describe.each(profiles)('$flag requirements', ({ flag, required }) => {
    it.each(Object.keys(required))('rejects missing or blank %s', (key) => {
      const env: NodeJS.ProcessEnv = { ...required, [flag]: '1' };
      delete env[key];
      expect(() => validateEnv(env)).toThrow(`${invalidEnv}${key}`);
      env[key] = '  ';
      expect(() => validateEnv(env)).toThrow(`${invalidEnv}${key}`);
    });
  });

  it('starts the HTTP server without brokers when all services are off', () => {
    Object.assign(process.env, disabledFlags);

    start();

    expect(mockListen).toHaveBeenCalledWith(4010);
    expect(mockRabbitSetup).not.toHaveBeenCalled();
    expect(mockKafkaSetup).not.toHaveBeenCalled();
  });

  it('reports all missing settings before starting any enabled service', () => {
    Object.assign(process.env, rabbit, core, {
      ENABLE_SCICAT_PROPOSAL_UPSERT: 'TRUE',
      ENABLE_SYNC_VISA_PROPOSALS: 'true',
    });

    expect(start).toThrow(
      /Invalid connector environment.*(?=.*\bSCICAT_BASE_URL\b)(?=.*\bVISA_DATABASE_URL\b)/
    );
    expect(mockListen).not.toHaveBeenCalled();
    expect(mockRabbitSetup).not.toHaveBeenCalled();
  });

  it('rejects an invalid service flag rather than silently disabling it', () => {
    expect(() => validateEnv({ ENABLE_SYNC_VISA_PROPOSALS: 'treu' })).toThrow(
      `${invalidEnv}ENABLE_SYNC_VISA_PROPOSALS`
    );
  });

  it('requires Kafka security settings only when their switches are on', () => {
    const nicos = profiles.find(
      ({ flag }) => flag === 'ENABLE_NICOS_TO_SCICHAT_MESSAGES'
    )!;
    expect(() =>
      validateEnv({
        ...nicos.required,
        [nicos.flag]: 'true',
        KAFKA_SASL_ENABLED: 'true',
        KAFKA_SSL_ENABLED: '1',
      })
    ).toThrow(
      `${invalidEnv}KAFKA_SASL_MECHANISM, KAFKA_SASL_USERNAME, KAFKA_SASL_PASSWORD, KAFKA_SSL_CA_FILE`
    );
  });
});
