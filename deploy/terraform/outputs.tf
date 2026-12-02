output "repository_uri" {
  description = "Public image URI, e.g. public.ecr.aws/<alias>/swag-rush"
  value       = aws_ecrpublic_repository.game.repository_uri
}

output "push_role_arn" {
  description = "Role for the GitHub Actions workflow (set as the AWS_ROLE_ARN repo variable)"
  value       = aws_iam_role.push.arn
}
