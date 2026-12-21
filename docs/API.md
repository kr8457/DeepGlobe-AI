# Services and API

## Architecture

- **Next.js** pre-renders the landing page and model documentation. The public model registry revalidates every 60 seconds. Private pages fetch user data and model metrics after login.
- **FastAPI** loads configured checkpoints at startup, runs predictions and manages user-owned projects. The modules in `backend/pipeline/` handle data preparation, model loading and evaluation.
- **MongoDB** stores accounts, projects, prediction logs, evaluation reports and feedback. Uploaded images and prediction files stay in private storage on the API server.
- **Express** verifies the session through FastAPI's `/me` endpoint before saving feedback.

### Authentication and deployment

FastAPI verifies Argon2id password hashes and issues signed JWTs valid for 20 minutes. Protected routes check account status and permissions on the server. The local frontend stores the token in `sessionStorage`. The development Compose configuration binds MongoDB to localhost without authentication. Before deploying publicly, enable database authentication, configure HTTPS and review session storage and allowed origins.

## Routes

Open [FastAPI Swagger UI](http://localhost:8000/docs) to inspect request bodies and try endpoints. Protected routes require a bearer token.

| Access              | Endpoints                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| Public              | `POST /register`, `POST /token`, `GET /health`, `GET /public/model-versions`                           |
| Signed in           | `GET /me`, `POST /predict` (multipart), `GET /metrics`                                                 |
| Comparisons         | `POST /compare/satellite`, `POST /compare/align`                                                       |
| History             | `GET /history`, `GET /history/{id}/mask`, `GET /history/{id}/assets/{original\|mask\|overlay}`         |
| Projects            | `GET /projects`, `POST /projects`, `GET /projects/{id}`, `PUT /projects/{id}`, `DELETE /projects/{id}` |
| Admin               | `GET /admin/models`, `GET /admin/users`, `PUT /admin/users/{id}`, `GET /admin/logs`                    |
| Admin pipeline      | `POST /admin/model/reload`, `POST /admin/pipeline/{gather\|clean\|features\|evaluate}`                 |
| Express (signed in) | `POST /feedback`                                                                                       |

Prediction logs include user, input metadata and hash, output and timestamp. Only the owner can access prediction images.

## Tests

Run tests from the repository root with `node --test frontend/tests/*.mjs` and `python -m pytest backend/tests`.
