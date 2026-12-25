import argparse
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader, Subset
from torchvision import datasets, transforms
from torchvision.models import MobileNet_V2_Weights, mobilenet_v2

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def set_seed(seed: int = 42) -> None:
    random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def stratified_split(targets: list[int], val_ratio: float = 0.2, seed: int = 42):
    rng = random.Random(seed)
    by_class: dict[int, list[int]] = defaultdict(list)
    for idx, label in enumerate(targets):
        by_class[label].append(idx)

    train_idx, val_idx = [], []
    for label, indices in by_class.items():
        rng.shuffle(indices)
        if len(indices) < 2:
            train_idx.extend(indices)
            continue
        n_val = max(1, int(len(indices) * val_ratio))
        val_idx.extend(indices[:n_val])
        train_idx.extend(indices[n_val:])
    return train_idx, val_idx


def build_model(num_classes: int, pretrained: bool = True) -> nn.Module:
    weights = MobileNet_V2_Weights.DEFAULT if pretrained else None
    model = mobilenet_v2(weights=weights)
    in_features = model.classifier[1].in_features
    model.classifier[1] = nn.Sequential(
        nn.Dropout(p=0.3),
        nn.Linear(in_features, num_classes),
    )
    return model


def train_crop(args: argparse.Namespace) -> None:
    set_seed(args.seed)
    data_dir = Path(args.data_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"
    print(f"Training '{args.crop}' on {device} (AMP={use_amp})")

    # Separate transforms so validation images never get random augmentation
    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(224, scale=(0.75, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(15),
        transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.15),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    val_tf = transforms.Compose([
        transforms.Resize(232),
        transforms.CenterCrop(224),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])

    base_ds = datasets.ImageFolder(root=data_dir)
    class_names = base_ds.classes
    num_classes = len(class_names)
    if num_classes < 2:
        raise ValueError(f"Expected at least 2 class folders in {data_dir}, found {num_classes}.")

    train_idx, val_idx = stratified_split(base_ds.targets, val_ratio=args.val_ratio, seed=args.seed)
    print(f"Classes ({num_classes}): {class_names}")
    print(f"Split: {len(train_idx)} train / {len(val_idx)} val images")

    train_ds = Subset(datasets.ImageFolder(root=data_dir, transform=train_tf), train_idx)
    val_ds = Subset(datasets.ImageFolder(root=data_dir, transform=val_tf), val_idx)

    train_loader = DataLoader(
        train_ds,
        batch_size=args.batch_size,
        shuffle=True,
        num_workers=args.num_workers,
        pin_memory=use_amp,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=use_amp,
    )

    # Inverse-frequency class weights reduce bias on imbalanced datasets
    train_counts = Counter(base_ds.targets[i] for i in train_idx)
    total_train = sum(train_counts.values())
    class_weights = torch.tensor(
        [total_train / (num_classes * max(1, train_counts[i])) for i in range(num_classes)],
        dtype=torch.float32,
        device=device,
    )

    model = build_model(num_classes, pretrained=True).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights, label_smoothing=0.05)

    # Lower LR on pretrained backbone, higher LR on new classification head
    optimizer = torch.optim.AdamW(
        [
            {"params": model.features.parameters(), "lr": args.lr * 0.1},
            {"params": model.classifier.parameters(), "lr": args.lr},
        ],
        weight_decay=1e-4,
    )
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)
    scaler = torch.amp.GradScaler(enabled=use_amp)

    best_val_acc = 0.0
    weights_path = out_dir / f"{args.crop}_model.pt"
    meta_path = out_dir / f"{args.crop}_classes.json"

    for epoch in range(1, args.epochs + 1):
        model.train()
        running_loss, correct, total = 0.0, 0, 0

        for images, labels in train_loader:
            images = images.to(device, non_blocking=True)
            labels = labels.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)

            with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
                logits = model(images)
                loss = criterion(logits, labels)

            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()

            running_loss += loss.item() * images.size(0)
            correct += (logits.argmax(dim=1) == labels).sum().item()
            total += labels.size(0)

        scheduler.step()
        train_loss = running_loss / total
        train_acc = correct / total

        model.eval()
        val_correct, val_total = 0, 0
        with torch.no_grad():
            for images, labels in val_loader:
                images = images.to(device, non_blocking=True)
                labels = labels.to(device, non_blocking=True)
                with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
                    logits = model(images)
                val_correct += (logits.argmax(dim=1) == labels).sum().item()
                val_total += labels.size(0)

        val_acc = val_correct / val_total if val_total else 0.0
        print(f"Epoch {epoch:02d}/{args.epochs} | loss={train_loss:.4f} | train_acc={train_acc:.3f} | val_acc={val_acc:.3f}")

        if val_acc >= best_val_acc:
            best_val_acc = val_acc
            torch.save(model.state_dict(), weights_path)

    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "crop": args.crop,
                "class_names": class_names,
                "best_val_acc": round(best_val_acc, 4),
                "resize": 232,
                "crop_size": 224,
                "mean": IMAGENET_MEAN,
                "std": IMAGENET_STD,
            },
            f,
            indent=2,
        )

    print(f"Saved best model ({best_val_acc:.3f}) -> {weights_path}")
    print(f"Saved class metadata -> {meta_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--crop", required=True, help="banana | cocoa | black_pepper | rubber")
    parser.add_argument("--data_dir", required=True, help="Path to crop ImageFolder directory")
    parser.add_argument("--out_dir", default="backend/models", help="Output folder for .pt and .json")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--batch_size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--val_ratio", type=float, default=0.2)
    parser.add_argument("--num_workers", type=int, default=2, help="Set 0 if Windows multiprocessing errors occur")
    parser.add_argument("--seed", type=int, default=42)
    train_crop(parser.parse_args())