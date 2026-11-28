-- Unknown historical roles stay NULL; changing accounts must not rewrite SLA history.
ALTER TABLE "comments" ADD COLUMN "author_role_at_creation" "Role";
