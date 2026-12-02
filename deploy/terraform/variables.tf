variable "repository_name" {
  type        = string
  description = "Name of the public ECR repository for the game image."
  default     = "swag-rush"
}

variable "github_repository" {
  type        = string
  description = "GitHub repo (owner/name) whose Actions workflow is allowed to push the image."
  default     = "pluralsh-demos/fluffy-succotash"
}

variable "github_owner_id" {
  type        = string
  description = "Numeric GitHub owner ID in the Actions OIDC subject. Required for repos created after 2026-07-15, which emit immutable subjects."
  default     = "126113327" # pluralsh-demos
}

variable "github_repository_id" {
  type        = string
  description = "Numeric GitHub repository ID in the Actions OIDC subject."
  default     = "1480036355" # pluralsh-demos/fluffy-succotash
}

variable "create_github_oidc_provider" {
  type        = bool
  description = "Create the GitHub Actions OIDC provider. Set false if the account already has token.actions.githubusercontent.com."
  default     = true
}
