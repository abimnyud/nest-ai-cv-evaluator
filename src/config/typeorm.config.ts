import { DataSource, DataSourceOptions } from 'typeorm';
import * as dotenv from 'dotenv';
import { join } from 'path';
import { SnakeNamingStrategy } from './snake-naming.strategy';

dotenv.config();

export const typeormConfig: DataSourceOptions = {
  type: 'postgres',
  host: process.env.POSTGRES_HOST,
  port: +(process.env.POSTGRES_PORT ?? 5432),
  username: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,
  migrations: [join(__dirname, '..', 'migrations/*.{ts,js}')],
  migrationsRun: true,
  entities: [__dirname + '/../**/*.entity.{ts,js}'],
  namingStrategy: new SnakeNamingStrategy(),
};

const dataSource = new DataSource(typeormConfig);
export default dataSource;
