import { MigrationInterface, QueryRunner } from 'typeorm';
import { addAdminRestaurant } from '../admin';
import { COMMON_RESTAURANTS } from '../seed/common-restaurants';

export class SeedCommonRestaurants1764240000001 implements MigrationInterface {
  name = 'SeedCommonRestaurants1764240000001';

  async up(q: QueryRunner): Promise<void> {
    for (const name of COMMON_RESTAURANTS) await addAdminRestaurant(q.manager, name);
  }

  async down(): Promise<void> {}
}
