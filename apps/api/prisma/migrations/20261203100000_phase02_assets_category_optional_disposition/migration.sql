-- Phase 02 (client instruction): Category removed from active Add Stock UX.
-- Non-destructive: existing category links are KEPT; only the NOT NULL requirement is relaxed.
ALTER TABLE "assets" ALTER COLUMN "category_id" DROP NOT NULL;
ALTER TABLE "non_asset_stock_items" ALTER COLUMN "category_id" DROP NOT NULL;

-- Append-only history for manual Update Status / Dispose Off / Write-Off actions.
CREATE TABLE "asset_status_changes" (
    "status_change_id" BIGSERIAL NOT NULL,
    "asset_id" BIGINT NOT NULL,
    "from_status" VARCHAR(64) NOT NULL,
    "to_status" VARCHAR(64) NOT NULL,
    "reason" TEXT,
    "effective_date" DATE NOT NULL,
    "changed_by_user_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_status_changes_pkey" PRIMARY KEY ("status_change_id")
);

CREATE INDEX "asset_status_changes_asset_id_created_at_idx" ON "asset_status_changes"("asset_id", "created_at");

ALTER TABLE "asset_status_changes" ADD CONSTRAINT "asset_status_changes_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("asset_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_status_changes" ADD CONSTRAINT "asset_status_changes_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
