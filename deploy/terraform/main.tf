# Public ECR repository for the Swag Rush game plus a GitHub Actions OIDC role that can push to it.
# The game's workflow (.github/workflows/release.yml in this repo) assumes `push_role_arn`
# and pushes to `repository_uri`; deploy/kubernetes reads `repository_uri` through this stack's outputs.

data "aws_caller_identity" "current" {}

resource "aws_ecrpublic_repository" "game" {
  repository_name = var.repository_name

  catalog_data {
    about_text        = "Swag Rush: Strip Run - a top-down swag-collecting game on the Las Vegas Strip. Source: https://github.com/${var.github_repository}"
    description       = "Swag Rush: Strip Run browser game served by unprivileged nginx on port 8080"
    architectures     = ["x86-64", "ARM 64"]
    operating_systems = ["Linux"]
  }
}

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.create_github_oidc_provider ? 1 : 0
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

locals {
  github_oidc_arn   = var.create_github_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : "arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/token.actions.githubusercontent.com"
  github_repo_parts = split("/", var.github_repository)
  # Repos created after 2026-07-15 (and older repos that opt in) emit
  # repo:OWNER@OWNER_ID/REPO@REPO_ID:ref:... — the name-only subject never matches.
  github_oidc_subject = "repo:${local.github_repo_parts[0]}@${var.github_owner_id}/${local.github_repo_parts[1]}@${var.github_repository_id}"
}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.github_oidc_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Only the default branch and version tags of this repo may push.
    # Subject confirmed via the repo's OIDC customization:
    # repo:pluralsh-demos@126113327/fluffy-succotash@1480036355
    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "${local.github_oidc_subject}:ref:refs/heads/main",
        "${local.github_oidc_subject}:ref:refs/tags/v*",
      ]
    }
  }
}

resource "aws_iam_role" "push" {
  name               = "${var.repository_name}-ecr-public-push"
  assume_role_policy = data.aws_iam_policy_document.trust.json
}

data "aws_iam_policy_document" "push" {
  statement {
    actions   = ["ecr-public:GetAuthorizationToken", "sts:GetServiceBearerToken"]
    resources = ["*"]
  }
  statement {
    actions = [
      "ecr-public:BatchCheckLayerAvailability",
      "ecr-public:CompleteLayerUpload",
      "ecr-public:InitiateLayerUpload",
      "ecr-public:PutImage",
      "ecr-public:UploadLayerPart",
      "ecr-public:DescribeImages",
      "ecr-public:DescribeRepositories",
    ]
    resources = [aws_ecrpublic_repository.game.arn]
  }
}

resource "aws_iam_role_policy" "push" {
  name   = "ecr-public-push"
  role   = aws_iam_role.push.id
  policy = data.aws_iam_policy_document.push.json
}
