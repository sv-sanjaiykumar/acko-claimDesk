"""Ops playbook constants (buildathon 02-rules, Part B1).

Required documents per claim type. This is the single source used by the seed
loader and the claim filing flow to build each claim's document requirements.
"""

from constants.enums import ClaimType, DocumentType

REQUIRED_DOCUMENTS: dict[ClaimType, tuple[DocumentType, ...]] = {
    ClaimType.ACCIDENT: (
        DocumentType.RC,
        DocumentType.DRIVING_LICENCE,
        DocumentType.REPAIR_ESTIMATE,
        DocumentType.PHOTOS,
    ),
    ClaimType.THEFT: (
        DocumentType.RC,
        DocumentType.DRIVING_LICENCE,
        DocumentType.FIR,
        DocumentType.BOTH_KEYS,
    ),
    ClaimType.FLOOD: (
        DocumentType.RC,
        DocumentType.PHOTOS,
        DocumentType.REPAIR_ESTIMATE,
    ),
    ClaimType.GLASS: (
        DocumentType.RC,
        DocumentType.PHOTOS,
        DocumentType.REPAIR_ESTIMATE,
    ),
}


def required_documents_for(claim_type: ClaimType) -> list[DocumentType]:
    """Return the documents required for a claim type (B1)."""
    return list(REQUIRED_DOCUMENTS.get(claim_type, ()))


def missing_documents_for(claim_type: ClaimType, submitted: list[str]) -> list[DocumentType]:
    """Return required documents not present in the submitted list (B1)."""
    submitted_upper = {d.upper() for d in submitted}
    return [doc for doc in required_documents_for(claim_type)
            if doc.value.upper() not in submitted_upper]
