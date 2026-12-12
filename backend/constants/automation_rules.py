"""Automation ruleset — the single, versioned source of triage/payout/SLA rules.

Everything the automation engine decides is driven from here (plus, where a
policy carries its own terms, from the policy row). No scores, no randomness:
each rule is an explicit condition with an id, severity and explanation.

RULESET_VERSION changes whenever thresholds/semantics change, so stored
triage/decision/payout rows remain interpretable afterwards.
"""

RULESET_VERSION = "2.0"

# --- Fast-track eligibility -------------------------------------------------
FAST_TRACK = {
    # Claim types eligible for the expedited path (theft is excluded: it needs
    # police/FIR verification that is not automatable deterministically).
    "eligible_claim_types": ["accident", "flood", "glass"],
    # Estimate at or below this amount may be fast-tracked automatically.
    # Claims above it route to manual review even when every other rule passes.
    "max_estimate_inr": 60000,
    # Auto-approval: the system authorizes the fast-track itself (decision
    # source "system") within the limit above. If disabled, candidates wait
    # for an authorized ops employee to confirm.
    "auto_approval": {
        "enabled": True,
        # The system never auto-approves above this even if auto mode is on.
        "hard_limit_inr": 60000,
    },
    # All of these rule_ids must PASS for eligibility (mandatory conditions).
    "mandatory_rules": [
        "POLICY_EXISTS",
        "POLICY_ACTIVE",
        "INCIDENT_WITHIN_POLICY",
        "DOCS_ALL_SUBMITTED",
        "DOCS_ALL_VERIFIED",
        "INCIDENT_INFO_COMPLETE",
        "NO_CONFLICTING_INFO",
        "NO_DUPLICATE_ACTIVE_CLAIM",
        "ESTIMATE_WITHIN_LIMITS",
        "NO_HIGH_SEVERITY_RISK",
        "VEHICLE_MATCHED",
    ],
}

# --- Risk indicators (indicators, never proof of fraud) ---------------------
RISK = {
    # Declarations that raise a high-severity indicator -> never fast-tracked.
    "high_severity_declarations": ["alcohol_involved", "commercial_use"],
    # Licence invalid -> high severity (policy exclusion territory).
    "invalid_licence_severity": "high",
    # Incident reported long after it happened (days) -> medium indicator.
    "late_reporting_days": 30,
    # Estimate suspiciously close to the fast-track ceiling (>= 95%).
    "estimate_ceiling_ratio": 0.95,
}

# --- Payout -----------------------------------------------------------------
PAYOUT = {
    # Deductible per claim type (INR). A type missing here means "not
    # configured" -> payout requires manual review rather than assuming zero.
    "deductible_inr": {"accident": 2000, "flood": 2500, "glass": 0, "theft": 0},
    # Depreciation rate by part material (percent of line total). Applied per
    # estimate line; waived entirely when the policy has zero_dep_addon
    # except for glass (zero-dep never covers glass in this ruleset).
    "depreciation_percent": {"metal": 10, "plastic": 25, "glass": 30, "rubber": 25},
    "zero_dep_excluded_parts": ["glass"],
    "calculation_version": "2.0",
}

# --- SLA (hours, by workflow stage) -----------------------------------------
SLA = {
    "default_targets_hours": {
        "document_verification": 24,
        "manual_review": 24,
        "fast_track_decision": 4,
        "senior_review": 48,
        "settlement": 72,
    },
    # Warn this many hours before the deadline.
    "warning_threshold_hours": 6,
    # Statuses that start each SLA stage (first entry = stage start).
    "stage_start_statuses": {
        "document_verification": ["docs_pending"],
        "manual_review": ["manual_review"],
        "fast_track_decision": ["fast_track_approved"],
        "senior_review": ["senior_review"],
        "settlement": ["approved", "customer_confirmation_pending"],
    },
    # Statuses that close the stage (stage completed).
    "closing_statuses": [
        "approved", "settled", "rejected", "auto_closed", "fast_track_approved",
        "senior_review", "reject_recommended", "manual_review", "docs_pending",
        "customer_confirmation_pending",
    ],
}
