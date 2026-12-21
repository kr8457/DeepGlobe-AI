"""Load seven-class segmentation checkpoints and reject incompatible weights."""

import hashlib, json, logging, re
import torch
from pydantic import BaseModel, ConfigDict, Field
from backend.config import setting
from .download_weights import weights
from .features import load, transform, validate_preprocessing

DEFAULT_MODEL = "default"


class ModelProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1)
    filename: str = Field(min_length=1)
    architecture: str = "unet"
    encoder: str = "resnet34"
    size: int = 512
    mean: list[float] = [0.485, 0.456, 0.406]
    std: list[float] = [0.229, 0.224, 0.225]
    order: list[int] = [0, 1, 2, 3, 4, 5, 6]
    device: str = "auto"
    independent_test_confirmed: bool = False


def model_profiles():
    profiles = {DEFAULT_MODEL: None}
    try:
        configured = json.loads(setting("MODEL_PROFILES", "{}"))
        if not isinstance(configured, dict):
            raise ValueError("MODEL_PROFILES must be a JSON object keyed by model ID")
    except ValueError:
        logging.exception("Invalid MODEL_PROFILES configuration")
        return profiles
    for model_id, profile in configured.items():
        try:
            if model_id == DEFAULT_MODEL or not re.fullmatch(
                r"[a-z0-9][a-z0-9_-]{0,63}", model_id
            ):
                raise ValueError(
                    "Model ID must use lowercase letters, digits, underscores or hyphens and cannot be default"
                )
            profiles[model_id] = ModelProfile.model_validate(profile)
        except ValueError:
            logging.exception("Invalid profile for model %s", model_id)
    return profiles


def model_name(profile):
    if profile is not None:
        return profile.name
    architecture = setting("MODEL_ARCHITECTURE", "unet").lower()
    title = {
        "unet": "U-Net",
        "unetplusplus": "U-Net++",
        "deeplabv3plus": "DeepLabV3+",
        "fpn": "FPN",
        "segformer": "SegFormer",
    }
    return setting(
        "MODEL_NAME",
        f"{title.get(architecture, architecture)} ({setting('MODEL_ENCODER', 'resnet34')})",
    )


def load_model(profile=None):
    if profile is None:
        path, c = weights(), load()
        architecture = setting("MODEL_ARCHITECTURE", "unet").lower()
        encoder = setting("MODEL_ENCODER", "resnet34")
        device = setting("MODEL_DEVICE", "auto")
    else:
        path = weights(profile.filename)
        c = validate_preprocessing(
            profile.model_dump(include={"size", "mean", "std", "order"})
        )
        architecture, encoder, device = (
            profile.architecture.lower(),
            profile.encoder,
            profile.device,
        )
    checkpoint = torch.load(path, map_location="cpu", weights_only=True)
    if architecture == "segformer":
        from transformers import SegformerConfig, SegformerForSemanticSegmentation

        model_config = (
            checkpoint.get("model_config") if isinstance(checkpoint, dict) else None
        )
        if not isinstance(model_config, dict):
            raise RuntimeError("SegFormer checkpoint must include its model_config")
        config = SegformerConfig.from_dict(model_config)
        if config.num_labels != 7 or config.num_channels != 3:
            raise RuntimeError(
                "SegFormer must accept RGB images and output seven classes"
            )
        net = SegformerForSemanticSegmentation(config)
    else:
        import segmentation_models_pytorch as smp

        architectures = {
            "unet": smp.Unet,
            "unetplusplus": smp.UnetPlusPlus,
            "deeplabv3plus": smp.DeepLabV3Plus,
            "fpn": smp.FPN,
        }
        if architecture not in architectures:
            raise RuntimeError("Unsupported segmentation architecture")
        net = architectures[architecture](
            encoder_name=encoder, encoder_weights=None, in_channels=3, classes=7
        )
    state = checkpoint
    for key in ("model_state_dict", "state_dict", "model"):
        if isinstance(state, dict) and key in state and isinstance(state[key], dict):
            state = state[key]
            break
    if not isinstance(state, dict) or not all(
        isinstance(v, torch.Tensor) for v in state.values()
    ):
        raise RuntimeError(
            "Checkpoint must contain a tensor state_dict; convert trusted serialized model offline"
        )
    state = {
        k.removeprefix("module.").removeprefix("_orig_mod."): v
        for k, v in state.items()
    }
    try:
        net.load_state_dict(state, strict=True)
    except RuntimeError as e:
        logging.error("Checkpoint architecture mismatch: %s", e)
        raise RuntimeError(
            "Checkpoint does not match MODEL_ARCHITECTURE/ENCODER and seven classes"
        ) from e
    device = torch.device(
        ("cuda" if torch.cuda.is_available() else "cpu") if device == "auto" else device
    )
    net.to(device).eval()
    with path.open("rb") as checkpoint:
        digest = hashlib.file_digest(checkpoint, "sha256")
    digest.update(str(c).encode())
    version = digest.hexdigest()[:16]
    return net, device, c, version


def probabilities(bundle, image):
    net, device, c, _ = bundle
    with torch.inference_mode():
        x = torch.from_numpy(transform(image, c)).unsqueeze(0).to(device)
        with torch.autocast(device_type=device.type, enabled=device.type == "cuda"):
            output = net(x)
            logits = output if isinstance(output, torch.Tensor) else output.logits
            if logits.shape[-2:] != x.shape[-2:]:
                logits = torch.nn.functional.interpolate(
                    logits, size=x.shape[-2:], mode="bilinear", align_corners=False
                )
        return (
            logits.float()
            .softmax(1)[0][[c["order"].index(i) for i in range(7)]]
            .cpu()
            .numpy()
        )
