# Inventory Forms corrections

Existing issuance and return permissions authorize fixed-asset corrections. Fixed-asset removal also requires asset management. Consumable edits and removals use asset management, which already governs consumable movements. Read-only form access uses the existing asset read permission.

Location, reference and recorded item condition are editable on active forms. An asset issuance's receiving department is editable on the matching custody transaction and form. Consumable department labels can be changed for named employees. A department-only recipient, the movement type, the employee, the item or asset identity, and the original movement date are fixed for saved forms.

A consumable quantity correction or removal requires the latest active item movement, an intact before/after balance, and a valid outstanding recipient balance. A fixed-asset removal requires the latest active custody event for every asset on the form and a consistent current custody state. Removing a return also requires a verifiable preceding issuance. Later stock/custody activity can make removal unavailable while non-stock details remain editable.

Delete reverses the eligible movement under the inventory lock and removes it from the active register and operational exports. The existing ledger rows, references, request keys and audit history remain available for reconciliation. Historical rows are marked as deleted. Current balances and new return eligibility exclude deleted movements.
