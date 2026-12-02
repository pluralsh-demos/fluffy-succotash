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

variable "create_github_oidc_provider" {
  type        = bool
  description = "Create the GitHub Actions OIDC provider. Set false if the account already has token.actions.githubusercontent.com."
  default     = true
}
