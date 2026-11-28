import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Sql } from './sql';

/** Application-wide query helper bound to the TypeORM data source. */
@Injectable()
export class Db extends Sql {
  constructor(readonly dataSource: DataSource) {
    super(dataSource.manager);
  }
}
