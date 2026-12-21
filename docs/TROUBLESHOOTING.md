# Setup troubleshooting

| Symptom                        | What to check                                                                                                                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PowerShell blocks npm scripts  | Use `npm.cmd` in place of `npm`. Run commands from the folder containing `docker-compose.yml`.                                                                                                           |
| MongoDB connection fails       | Start Docker Desktop and run `docker compose up -d mongo`. Check `docker compose ps` and whether another MongoDB instance occupies port 27017.                                                           |
| Login fails on a fresh install | Register locally or run `.\.venv\Scripts\python.exe -m backend.create_admin` once with a new email. Accounts are local to each database.                                                                 |
| Predictions return 503         | Inspect the API terminal and [loaded models](http://localhost:8000/public/model-versions). Check the checkpoint path, architecture and encoder in [model setup](MODELS.md). Restart FastAPI after edits. |
| Metrics is empty               | A new database has no evaluation reports. Follow the [evaluation guide](AI_PIPELINE.md).                                                                                                                 |
| Browser cannot reach the API   | Open [API health](http://localhost:8000/health). Use `http://localhost:3000` for the frontend and check `FRONTEND_ORIGIN` and `frontend/.env.local`.                                                     |

## Performance and rendering

Run one FastAPI worker so the process keeps one copy of each enabled model and one pipeline lock. CPU inference works. For NVIDIA acceleration, install compatible CUDA builds of PyTorch and torchvision and set `MODEL_DEVICE=auto`. Check with `.\.venv\Scripts\python.exe -c "import torch; print(torch.cuda.is_available())"`.

To demonstrate ISR caching, keep FastAPI running, stop the frontend dev server and run `npm run build` followed by `npm start` in `frontend/`.
