import { MigrationInterface, QueryRunner } from 'typeorm';
import { addAdminTopping } from '../admin';
import { COMMON_TOPPINGS } from '../seed/common-toppings';

export class SeedCommonToppings1764240000002 implements MigrationInterface {
  name = 'SeedCommonToppings1764240000002';

  async up(q: QueryRunner): Promise<void> {
    for (const name of COMMON_TOPPINGS) await addAdminTopping(q.manager, name);
  }

  async down(): Promise<void> {}
}
