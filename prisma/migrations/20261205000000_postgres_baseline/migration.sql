-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "NurseUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'nurse',
    "phcId" TEXT NOT NULL DEFAULT 'demo-phc',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NurseUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "patientId" TEXT NOT NULL,
    "phcId" TEXT NOT NULL DEFAULT 'demo-phc',
    "fullName" TEXT NOT NULL,
    "ageYears" INTEGER,
    "dateOfBirth" TEXT,
    "gender" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("patientId")
);

-- CreateTable
CREATE TABLE "Report" (
    "reportId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "phcId" TEXT NOT NULL DEFAULT 'demo-phc',
    "documentType" TEXT,
    "hospitalOrLab" TEXT,
    "doctorName" TEXT,
    "reportDate" TEXT,
    "reportDatePrinted" TEXT,
    "uploadDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationStatus" TEXT NOT NULL DEFAULT 'verified',
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedById" TEXT,
    "verifiedByName" TEXT NOT NULL,
    "importedById" TEXT,
    "legacySource" TEXT,
    "documentPath" TEXT,
    "documentName" TEXT,
    "documentMime" TEXT,
    "documentSize" INTEGER,
    "documentSha256" TEXT,
    "submissionId" TEXT NOT NULL,
    "extractedReportData" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("reportId")
);

-- CreateTable
CREATE TABLE "TestResult" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "testName" TEXT,
    "result" TEXT,
    "unit" TEXT,
    "referenceRange" TEXT,
    "sourceText" TEXT,
    "confidence" TEXT NOT NULL,
    "verificationStatus" TEXT NOT NULL DEFAULT 'verified',

    CONSTRAINT "TestResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationRecord" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "nurseId" TEXT,
    "nurseName" TEXT NOT NULL,
    "extractionConfirmed" BOOLEAN NOT NULL,
    "patientConfirmed" BOOLEAN NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClinicalRule" (
    "ruleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "analyteCode" TEXT NOT NULL,
    "testNames" JSONB NOT NULL,
    "units" JSONB NOT NULL,
    "ageMinYears" DOUBLE PRECISION,
    "ageMaxYears" DOUBLE PRECISION,
    "sex" TEXT,
    "criticalLow" DOUBLE PRECISION,
    "criticalHigh" DOUBLE PRECISION,
    "urgentLow" DOUBLE PRECISION,
    "urgentHigh" DOUBLE PRECISION,
    "escalationInstruction" TEXT,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "effectiveFrom" TEXT NOT NULL,
    "effectiveTo" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "approvedAt" TIMESTAMP(3),
    "retiredById" TEXT,
    "retiredAt" TIMESTAMP(3),

    CONSTRAINT "ClinicalRule_pkey" PRIMARY KEY ("ruleId","version")
);

-- CreateTable
CREATE TABLE "ClinicalRuleEvent" (
    "id" SERIAL NOT NULL,
    "ruleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "ClinicalRuleEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportClassification" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "overallSeverity" TEXT NOT NULL,
    "verificationComplete" BOOLEAN NOT NULL,
    "thresholdsActive" BOOLEAN NOT NULL,
    "ruleset" JSONB NOT NULL,
    "classification" JSONB NOT NULL,
    "classifiedById" TEXT,
    "classifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportClassification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultClassification" (
    "classificationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "testName" TEXT,
    "severity" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "ruleId" TEXT,
    "ruleVersion" INTEGER,
    "referenceRange" TEXT,
    "unit" TEXT,
    "verified" BOOLEAN NOT NULL,

    CONSTRAINT "ResultClassification_pkey" PRIMARY KEY ("classificationId","position")
);

-- CreateTable
CREATE TABLE "ReportReview" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "classificationId" TEXT,
    "severityAtReview" TEXT NOT NULL,
    "reviewedById" TEXT NOT NULL,
    "reviewedByName" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSummary" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "content" JSONB NOT NULL,
    "facts" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL,
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "ReportSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SummaryApprovalEvent" (
    "id" TEXT NOT NULL,
    "summaryId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentSnapshot" JSONB NOT NULL,

    CONSTRAINT "SummaryApprovalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppShareAudit" (
    "id" TEXT NOT NULL,
    "summaryId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "sharedById" TEXT NOT NULL,
    "phoneMasked" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppShareAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NurseUser_email_key" ON "NurseUser"("email");

-- CreateIndex
CREATE INDEX "Patient_phcId_phone_idx" ON "Patient"("phcId", "phone");

-- CreateIndex
CREATE INDEX "Patient_phcId_fullName_idx" ON "Patient"("phcId", "fullName");

-- CreateIndex
CREATE UNIQUE INDEX "Report_documentPath_key" ON "Report"("documentPath");

-- CreateIndex
CREATE UNIQUE INDEX "Report_documentSha256_key" ON "Report"("documentSha256");

-- CreateIndex
CREATE UNIQUE INDEX "Report_submissionId_key" ON "Report"("submissionId");

-- CreateIndex
CREATE INDEX "Report_patientId_reportDate_idx" ON "Report"("patientId", "reportDate");

-- CreateIndex
CREATE INDEX "Report_phcId_uploadDate_idx" ON "Report"("phcId", "uploadDate");

-- CreateIndex
CREATE UNIQUE INDEX "TestResult_reportId_position_key" ON "TestResult"("reportId", "position");

-- CreateIndex
CREATE INDEX "VerificationRecord_reportId_idx" ON "VerificationRecord"("reportId");

-- CreateIndex
CREATE INDEX "ClinicalRule_status_idx" ON "ClinicalRule"("status");

-- CreateIndex
CREATE INDEX "ReportClassification_reportId_classifiedAt_idx" ON "ReportClassification"("reportId", "classifiedAt");

-- CreateIndex
CREATE INDEX "ReportReview_reportId_reviewedAt_idx" ON "ReportReview"("reportId", "reviewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSummary_reportId_language_revision_key" ON "ReportSummary"("reportId", "language", "revision");

-- CreateIndex
CREATE INDEX "SummaryApprovalEvent_summaryId_at_idx" ON "SummaryApprovalEvent"("summaryId", "at");

-- CreateIndex
CREATE INDEX "WhatsAppShareAudit_patientId_createdAt_idx" ON "WhatsAppShareAudit"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_entityType_entityId_idx" ON "AuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditEvent_at_idx" ON "AuditEvent"("at");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("patientId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestResult" ADD CONSTRAINT "TestResult_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("reportId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationRecord" ADD CONSTRAINT "VerificationRecord_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("reportId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportClassification" ADD CONSTRAINT "ReportClassification_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("reportId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultClassification" ADD CONSTRAINT "ResultClassification_classificationId_fkey" FOREIGN KEY ("classificationId") REFERENCES "ReportClassification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportReview" ADD CONSTRAINT "ReportReview_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("reportId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportReview" ADD CONSTRAINT "ReportReview_classificationId_fkey" FOREIGN KEY ("classificationId") REFERENCES "ReportClassification"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportSummary" ADD CONSTRAINT "ReportSummary_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("reportId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportSummary" ADD CONSTRAINT "ReportSummary_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("patientId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SummaryApprovalEvent" ADD CONSTRAINT "SummaryApprovalEvent_summaryId_fkey" FOREIGN KEY ("summaryId") REFERENCES "ReportSummary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppShareAudit" ADD CONSTRAINT "WhatsAppShareAudit_summaryId_fkey" FOREIGN KEY ("summaryId") REFERENCES "ReportSummary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppShareAudit" ADD CONSTRAINT "WhatsAppShareAudit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("patientId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row-level security ON with NO policies: Supabase's public (anon/authenticated) API roles
-- can read nothing. The app reaches the data only from the server, through Prisma.
ALTER TABLE "NurseUser" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Patient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Report" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TestResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VerificationRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClinicalRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClinicalRuleEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportClassification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResultClassification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportReview" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReportSummary" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SummaryApprovalEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppShareAudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditEvent" ENABLE ROW LEVEL SECURITY;

-- Private storage bucket for original report documents (no public URLs).
INSERT INTO storage.buckets (id, name, public) VALUES ('reports', 'reports', false) ON CONFLICT (id) DO NOTHING;
