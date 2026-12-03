import argparse
import pathlib
import re
import sys

import yaml


NAME_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def read_frontmatter(skill_file: pathlib.Path) -> tuple[str, bool]:
    raw = skill_file.read_bytes()
    has_bom = raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8-sig")
    normalized = text.replace("\r\n", "\n")
    match = re.match(r"^---\n([\s\S]*?)\n---(?:\n|$)", normalized)
    if not match:
        return normalized[:8192], has_bom
    return match.group(1), has_bom


def validate_required_skills(skills_root: pathlib.Path) -> list[str]:
    errors: list[str] = []
    for skill_directory in sorted(skills_root.iterdir(), key=lambda item: item.name):
        if not skill_directory.is_dir() or skill_directory.is_symlink():
            continue
        skill_file = skill_directory / "SKILL.md"
        if not skill_file.is_file():
            continue
        try:
            frontmatter, has_bom = read_frontmatter(skill_file)
        except (OSError, UnicodeDecodeError) as error:
            errors.append(f"{skill_directory.name}: UTF-8 读取失败：{error}")
            continue
        mentions_policy = "ruoyi-plus-eval-policy" in frontmatter
        try:
            data = yaml.safe_load(frontmatter)
        except yaml.YAMLError as error:
            if mentions_policy:
                errors.append(f"{skill_directory.name}: required metadata 所在 frontmatter 不是合法 YAML：{error}")
            continue
        if not isinstance(data, dict):
            if mentions_policy:
                errors.append(f"{skill_directory.name}: frontmatter 必须是 YAML 映射。")
            continue
        metadata = data.get("metadata", {})
        if not isinstance(metadata, dict):
            if mentions_policy:
                errors.append(f"{skill_directory.name}: metadata 必须是字符串映射。")
            continue
        policy = metadata.get("ruoyi-plus-eval-policy", "native")
        if policy != "required":
            continue
        if has_bom:
            errors.append(f"{skill_directory.name}: SKILL.md 不得包含 UTF-8 BOM。")
        name = data.get("name")
        description = data.get("description")
        if not isinstance(name, str) or not NAME_PATTERN.fullmatch(name) or name != skill_directory.name:
            errors.append(f"{skill_directory.name}: name 缺失、格式错误或与目录名不一致。")
        if not isinstance(description, str) or not description.strip():
            errors.append(f"{skill_directory.name}: description 必须是非空字符串。")
        for key, value in metadata.items():
            if not isinstance(key, str) or not isinstance(value, str):
                errors.append(f"{skill_directory.name}: metadata 的键和值必须都是字符串。")
                break
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="校验 required 技能的真实 YAML frontmatter。")
    parser.add_argument("--skills-root", required=True)
    arguments = parser.parse_args()
    skills_root = pathlib.Path(arguments.skills_root).resolve()
    if not skills_root.is_dir():
        print(f"技能目录不存在：{skills_root}", file=sys.stderr)
        return 1
    errors = validate_required_skills(skills_root)
    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        return 1
    print(f"required 技能 YAML 校验通过：{skills_root}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
