import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1759818686077 implements MigrationInterface {
  name = 'Init1759818686077';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "document" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "filename" character varying NOT NULL, "path" character varying NOT NULL, "created_date" TIMESTAMP NOT NULL DEFAULT now(), "updated_date" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_e57d3357f83f3cdc0acffc3d777" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."evaluation_job_state_enum" AS ENUM('queued', 'processing', 'completed', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "evaluation" ("id" SERIAL NOT NULL, "job_state" "public"."evaluation_job_state_enum" NOT NULL, "result" json, "job_title" character varying NOT NULL, "execution_time" numeric(10,2), "input_token_count" integer, "output_token_count" integer, "total_token_count" integer, "created_date" TIMESTAMP NOT NULL DEFAULT now(), "updated_date" TIMESTAMP NOT NULL DEFAULT now(), "cv_document_id" uuid, "project_report_document_id" uuid, CONSTRAINT "PK_b72edd439b9db736f55b584fa54" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation" ADD CONSTRAINT "FK_011a92843e98010a045543d86da" FOREIGN KEY ("cv_document_id") REFERENCES "document"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation" ADD CONSTRAINT "FK_4c08a552465d713a5b3c1591135" FOREIGN KEY ("project_report_document_id") REFERENCES "document"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "evaluation" DROP CONSTRAINT "FK_4c08a552465d713a5b3c1591135"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluation" DROP CONSTRAINT "FK_011a92843e98010a045543d86da"`,
    );
    await queryRunner.query(`DROP TABLE "evaluation"`);
    await queryRunner.query(`DROP TYPE "public"."evaluation_job_state_enum"`);
    await queryRunner.query(`DROP TABLE "document"`);
  }
}
