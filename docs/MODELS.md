# Model setup

## Where to get weights

The repository excludes third-party model weights. Download compatible pretrained weights from the original authors under their terms, or train a compatible seven-class model separately. This repository handles inference and evaluation. It does not include a training script. Accounts, uploads and evaluation records stay in your own MongoDB instance. A fresh database starts empty.

The team uses a U-Net ResNet-50 checkpoint named `best.pt`. Its exact Hugging Face source URL is unverified. If you have permission to use the team copy, place it in `backend/artifacts/weights/` and follow the [Windows setup](../README.md#windows-setup-powershell). The settings below assume 512-pixel inputs, ImageNet normalization and the standard seven-class order for this file.

- `deepglobe-unet-resnet34.pt` is David Mora's epoch-20 U-Net checkpoint. Its profile uses the RGB normalization documented in the training code. [Checkpoint and training source](https://github.com/DavidFM43/landcover-segmentation)
- `deepglobe-segformer-b0.pt` packages Florian Morel's published Safetensors weights and configuration. The publisher does not specify preprocessing, so the profile uses 512-pixel inputs and ImageNet normalization. [Published weights and configuration](https://huggingface.co/florian-morel22/segformer-b0-deepglobe-land-cover/tree/bef722a)
- `deepglobe-deeplabv3plus-resnet50.pt` contains the tensor weights extracted from the downloaded `best_model (1).pth`. The profile uses the notebook's class order, 1024-pixel input size, and ImageNet normalization. The app resizes uploaded images to that size. [Training notebook](https://www.kaggle.com/code/balraj98/deepglobe-land-cover-classification-deeplabv3?scriptVersionId=46628687)

## Enable multiple models

The following settings reproduce the local model configuration once the four compatible checkpoint files are present in `backend/artifacts/weights/`. Copy these settings into the root `.env` in place of the corresponding entries. Omit any optional profiles you do not have.

```dotenv
MODEL_FILENAME=best.pt
MODEL_ARCHITECTURE=unet
MODEL_ENCODER=resnet50
MODEL_PROFILES='{"unet-resnet34":{"name":"U-Net (ResNet-34)","filename":"deepglobe-unet-resnet34.pt","architecture":"unet","encoder":"resnet34","size":512,"mean":[0.4085,0.3798,0.2822],"std":[0.141,0.1051,0.0927]},"segformer-b0":{"name":"SegFormer B0","filename":"deepglobe-segformer-b0.pt","architecture":"segformer","encoder":"mit_b0","size":512},"deeplabv3plus-resnet50":{"name":"DeepLabV3+ (ResNet-50)","filename":"deepglobe-deeplabv3plus-resnet50.pt","architecture":"deeplabv3plus","encoder":"resnet50","size":1024}}'
```

Checkpoints must contain compatible PyTorch tensor state dictionaries. Changing a filename alone cannot convert a serialized model or a Safetensors file. For SegFormer, load the publisher's model with Transformers and save a dictionary containing `model_config` from `model.config.to_dict()` and `state_dict` from `model.state_dict()` using `torch.save`. After starting FastAPI, check `http://localhost:8000/public/model-versions` for the loaded models.

## Add a custom checkpoint

The workspace and metrics pages let you select a model. The existing `MODEL_*` settings configure the `default` entry. To add another model, place its trained PyTorch `.pt` checkpoint in `backend/artifacts/weights/` and add a profile to `.env`. Use the checkpoint's actual architecture, encoder and preprocessing. For example, for a trained SMP DeepLabV3+ / ResNet-34 checkpoint:

```dotenv
MODEL_PROFILES='{"deeplab-resnet34":{"name":"DeepLabV3+ (ResNet-34)","filename":"deeplab-resnet34.pt","architecture":"deeplabv3plus","encoder":"resnet34","size":512,"mean":[0.485,0.456,0.406],"std":[0.229,0.224,0.225],"order":[0,1,2,3,4,5,6],"device":"cpu"}}'
```

Use a unique ID for each entry. The loader supports the four SMP architectures and `segformer`, and every model must output the seven DeepGlobe classes. A SegFormer `.pt` file contains the Transformers `model_config` dictionary and a tensor `state_dict`. The API loads each configured checkpoint at startup, so allow enough RAM or GPU memory for the profiles you enable. Restart the API after editing `.env`. The admin page can reload a configured checkpoint and evaluate a selected model. Set a profile's `independent_test_confirmed` flag only after checking its training split.

Match `MODEL_CLASS_ORDER` to the canonical class IDs in checkpoint channel order. Custom architectures or decoder options require changes to `backend/pipeline/model.py`. Ask the original publisher to convert full pickled models to tensor state dictionaries. The loader rejects incompatible weights.

## Download from Kaggle

For a compatible checkpoint on Kaggle, set `KAGGLE_WEIGHTS_DATASET_SLUG` to `owner/dataset` and `MODEL_FILENAME` to the exact `.pt` basename. The downloader skips existing files. See [Kaggle setup](AI_PIPELINE.md#kaggle-setup) for credentials.

`GET /public/model-versions` lists the ready model IDs. Send `model_id` as a multipart form field with `POST /predict` or as a query parameter to `GET /metrics`, `POST /admin/model/reload`, and `POST /admin/pipeline/evaluate`. Omitting it selects the default model.
