-- CreateTable
CREATE TABLE "NurseUser" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'nurse',
    "phcId" TEXT NOT NULL DEFAULT 'demo-phc',
    "passwordHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "NurseUser" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Patient" (
    "patientId" TEXT NOT NULL PRIMARY KEY,
    "phcId" TEXT NOT NULL DEFAULT 'demo-phc',
    "fullName" TEXT NOT NULL,
    "ageYears" INTEGER,
    "dateOfBirth" TEXT,
    "gender" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Report" (
    "reportId" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "phcId" TEXT NOT NULL DEFAULT 'demo-phc',
    "documentType" TEXT,
    "hospitalOrLab" TEXT,
    "doctorName" TEXT,
    "reportDate" TEXT,
    "reportDatePrinted" TEXT,
    "uploadDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationStatus" TEXT NOT NULL DEFAULT 'verified',
    "verifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Report_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("patientId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TestResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reportId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "testName" TEXT,
    "result" TEXT,
    "unit" TEXT,
    "referenceRange" TEXT,
    "sourceText" TEXT,
    "confidence" TEXT NOT NULL,
    "verificationStatus" TEXT NOT NULL DEFAULT 'verified',
    CONSTRAINT "TestResult_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report" ("reportId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VerificationRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reportId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "nurseId" TEXT,
    "nurseName" TEXT NOT NULL,
    "extractionConfirmed" BOOLEAN NOT NULL,
    "patientConfirmed" BOOLEAN NOT NULL,
    "verifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VerificationRecord_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report" ("reportId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClinicalRule" (
    "ruleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "analyteCode" TEXT NOT NULL,
    "testNames" JSONB NOT NULL,
    "units" JSONB NOT NULL,
    "ageMinYears" REAL,
    "ageMaxYears" REAL,
    "sex" TEXT,
    "criticalLow" REAL,
    "criticalHigh" REAL,
    "urgentLow" REAL,
    "urgentHigh" REAL,
    "escalationInstruction" TEXT,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "effectiveFrom" TEXT NOT NULL,
    "effectiveTo" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "approvedAt" DATETIME,
    "retiredById" TEXT,
    "retiredAt" DATETIME,

    PRIMARY KEY ("ruleId", "version")
);

-- CreateTable
CREATE TABLE "ClinicalRuleEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ruleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL
);

-- CreateTable
CREATE TABLE "ReportClassification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reportId" TEXT NOT NULL,
    "overallSeverity" TEXT NOT NULL,
    "verificationComplete" BOOLEAN NOT NULL,
    "thresholdsActive" BOOLEAN NOT NULL,
    "ruleset" JSONB NOT NULL,
    "classification" JSONB NOT NULL,
    "classifiedById" TEXT,
    "classifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReportClassification_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report" ("reportId") ON DELETE CASCADE ON UPDATE CASCADE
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

    PRIMARY KEY ("classificationId", "position"),
    CONSTRAINT "ResultClassification_classificationId_fkey" FOREIGN KEY ("classificationId") REFERENCES "ReportClassification" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReportReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reportId" TEXT NOT NULL,
    "classificationId" TEXT,
    "severityAtReview" TEXT NOT NULL,
    "reviewedById" TEXT NOT NULL,
    "reviewedByName" TEXT NOT NULL,
    "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReportReview_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report" ("reportId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReportReview_classificationId_fkey" FOREIGN KEY ("classificationId") REFERENCES "ReportClassification" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReportSummary" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reportId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "content" JSONB NOT NULL,
    "facts" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "generatedAt" DATETIME NOT NULL,
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "approvedAt" DATETIME,
    CONSTRAINT "ReportSummary_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report" ("reportId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReportSummary_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("patientId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SummaryApprovalEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "summaryId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentSnapshot" JSONB NOT NULL,
    CONSTRAINT "SummaryApprovalEvent_summaryId_fkey" FOREIGN KEY ("summaryId") REFERENCES "ReportSummary" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WhatsAppShareAudit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "summaryId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "sharedById" TEXT NOT NULL,
    "phoneMasked" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WhatsAppShareAudit_summaryId_fkey" FOREIGN KEY ("summaryId") REFERENCES "ReportSummary" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WhatsAppShareAudit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("patientId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB
);

-- CreateIndex
CREATE UNIQUE INDEX "NurseUser_email_key" ON "NurseUser"("email");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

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
