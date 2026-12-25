-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "aeo_geo" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "poa_plans" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "ready_at" TIMESTAMP(3),
    "due_date" TEXT,
    "request_date" TEXT,
    "request_to" TEXT,
    "request_by_id" TEXT,
    "request_at" TIMESTAMP(3),
    "date_note" TEXT,

    CONSTRAINT "poa_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poa_tasks" (
    "id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "assignee_id" TEXT NOT NULL,
    "from_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "due_date" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "done_on" TEXT,
    "request_date" TEXT,
    "reply" TEXT,
    "carried_from" TEXT,
    "moved_to" TEXT,
    "suggestion_key" TEXT,
    "added_on" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "poa_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poa_suggestions" (
    "client_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "item" JSONB NOT NULL,

    CONSTRAINT "poa_suggestions_pkey" PRIMARY KEY ("client_id","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "poa_plans_client_id_month_key" ON "poa_plans"("client_id", "month");

-- CreateIndex
CREATE INDEX "poa_tasks_plan_id_idx" ON "poa_tasks"("plan_id");

-- CreateIndex
CREATE INDEX "poa_tasks_assignee_id_status_idx" ON "poa_tasks"("assignee_id", "status");

-- AddForeignKey
ALTER TABLE "poa_plans" ADD CONSTRAINT "poa_plans_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poa_tasks" ADD CONSTRAINT "poa_tasks_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "poa_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poa_suggestions" ADD CONSTRAINT "poa_suggestions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

