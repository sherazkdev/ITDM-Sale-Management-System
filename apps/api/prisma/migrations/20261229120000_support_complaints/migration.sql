-- CreateEnum
CREATE TYPE "ComplaintLocation" AS ENUM ('ISLAMABAD', 'RPF', 'PORTABLE_WELL');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('UNDER_PROCESS', 'CLOSE');

-- CreateTable
CREATE TABLE "support_complaints" (
    "complaint_id" BIGSERIAL NOT NULL,
    "complaint_number" VARCHAR(64) NOT NULL,
    "complaint_date" DATE NOT NULL,
    "requester_id" BIGINT NOT NULL,
    "location" "ComplaintLocation" NOT NULL,
    "department_id" BIGINT,
    "complaint_type" VARCHAR(255) NOT NULL,
    "assignee_id" BIGINT NOT NULL,
    "status" "ComplaintStatus" NOT NULL,
    "solved_on" DATE,
    "solution_detail" TEXT,

    CONSTRAINT "support_complaints_pkey" PRIMARY KEY ("complaint_id"),
    CONSTRAINT "support_complaints_solved_on_check" CHECK (
      ("status" <> 'CLOSE' OR "solved_on" IS NOT NULL)
      AND ("solved_on" IS NULL OR "solved_on" >= "complaint_date")
    )
);

-- CreateTable
CREATE TABLE "complaint_progress" (
    "progress_id" BIGSERIAL NOT NULL,
    "complaint_id" BIGINT NOT NULL,
    "progress_date" DATE NOT NULL,
    "details" TEXT NOT NULL,

    CONSTRAINT "complaint_progress_pkey" PRIMARY KEY ("progress_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "support_complaints_complaint_number_key" ON "support_complaints"("complaint_number");

-- CreateIndex
CREATE INDEX "support_complaints_requester_id_idx" ON "support_complaints"("requester_id");

-- CreateIndex
CREATE INDEX "support_complaints_assignee_id_idx" ON "support_complaints"("assignee_id");

-- CreateIndex
CREATE INDEX "support_complaints_department_id_idx" ON "support_complaints"("department_id");

-- CreateIndex
CREATE INDEX "complaint_progress_complaint_id_progress_date_progress_id_idx" ON "complaint_progress"("complaint_id", "progress_date", "progress_id");

-- AddForeignKey
ALTER TABLE "support_complaints" ADD CONSTRAINT "support_complaints_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_complaints" ADD CONSTRAINT "support_complaints_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_complaints" ADD CONSTRAINT "support_complaints_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("department_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaint_progress" ADD CONSTRAINT "complaint_progress_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "support_complaints"("complaint_id") ON DELETE RESTRICT ON UPDATE CASCADE;
