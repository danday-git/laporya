ALTER TABLE "tickets" ADD COLUMN "client_request_id" TEXT, ADD COLUMN "request_fingerprint" TEXT;
CREATE UNIQUE INDEX "tickets_requester_id_client_request_id_key" ON "tickets"("requester_id", "client_request_id");
