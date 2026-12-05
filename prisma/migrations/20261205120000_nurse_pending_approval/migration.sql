-- Self sign-up: accounts wait for a clinical admin to approve them.
ALTER TABLE "NurseUser" ADD COLUMN "pendingApproval" BOOLEAN NOT NULL DEFAULT false;
