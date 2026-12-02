# Deploy

Everything needed to publish and run Swag Rush lives in this public repo and is applied by [Plural](https://plural.sh):

| Path | Applied as | What |
|---|---|---|
| `bootstrap.yaml` | Once: `kubectl apply` on the Plural mgmt cluster, or committed to the fleet's GitOps bootstrap folder | GitRepository (this public repo) + `swag-rush-bootstrap` ServiceDeployment that syncs `plural/` |
| `plural/swag-rush.yaml` | Synced by `swag-rush-bootstrap` on every merge to `main` | The InfrastructureStack and ServiceDeployment below |
| `terraform/` | Plural `InfrastructureStack` `swag-rush` (mgmt cluster) | ECR **Public** repo `swag-rush` (us-east-1) + IAM role GitHub Actions assumes via OIDC to push (only `main` and `v*` tags of this repo) |
| `kubernetes/` | Plural `ServiceDeployment` `swag-rush` → `ekslab-prod` | Deployment (2 replicas, non-root, read-only FS), Service, PDB, Ingress |

## Bootstrap (one time)

`bootstrap.yaml` only points Plural at this repo; everything else is synced from `plural/` on `main`. Either:

```bash
kubectl apply -f deploy/bootstrap.yaml   # against the Plural management cluster
```

or commit the same file into the fleet's GitOps bootstrap folder. The `ekslab` lab does the latter
(`plrl-eksdemo-mgmt/bootstrap/apps/swag-rush.yaml`). Then approve the `swag-rush` stack run in the Plural console.
From then on, changes merged to `main` here roll out automatically.

## Templating

`*.liquid` files are templated by Plural:

- `imports["swag-rush"].repository_uri` — the stack's output, so the image URI never needs hand-editing
- `configuration.hostname` — `swag-rush.lab.pocs.plural.sh`
- `configuration.imageTag` — `latest` by default; set to a commit SHA for pinned rollouts

Ingress: `ingressClassName: traefik`, TLS secret `swag-rush-tls` issued by cert-manager's `dns01` ClusterIssuer
(Route53 DNS-01, so it works with any ingress class); external-dns publishes the host into `lab.pocs.plural.sh`.

## Publishing

No setup needed: once the stack has applied, `.github/workflows/release.yml` assumes the deterministic push role
(`arn:aws:iam::418295709213:role/swag-rush-ecr-public-push`) and looks up the repository URI itself. Re-run the latest
`release` run on `main` (or push to `main`) to publish. Set repo variables `AWS_ROLE_ARN` / `ECR_REPOSITORY_URI` only
to override those defaults.

Pre-flight checks on `ekslab-prod` (not verifiable from outside the cluster): an IngressClass named `traefik` exists,
and the `dns01` ClusterIssuer is installed. If the AWS account already has the GitHub OIDC provider
(`token.actions.githubusercontent.com`), set the stack variable `create_github_oidc_provider = false`.
