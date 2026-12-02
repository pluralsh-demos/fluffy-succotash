terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }
}

# ECR Public only exists in us-east-1, whatever region the rest of the lab runs in.
provider "aws" {
  region = "us-east-1"
}
