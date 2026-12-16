import 'reflect-metadata';
import dotenv from 'dotenv';

import validateEnv from './validateEnv';

switch (process.env.NODE_ENV) {
  case 'test':
    dotenv.config({ path: './.env.tests', quiet: true });
    require('./dependencyConfigTest');
    break;
  default:
    dotenv.config({ path: './.env', quiet: true });
    validateEnv();
    require('./dependencyConfigRun');
}
