use std::fs;
use std::path::Path;

fn main() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let root = manifest_dir.parent().expect("parent of src-tauri");
    let dist_web = manifest_dir.join("dist-web");

    if dist_web.exists() {
        fs::remove_dir_all(&dist_web).expect("failed to remove stale dist-web");
    }
    let web = root.join("web");
    copy_dir_recursive(&web, &dist_web);
    println!("cargo:rerun-if-changed={}", web.display());

    let handbooks = root.join("handbooks");
    copy_dir_recursive(&handbooks, &dist_web.join("handbooks"));
    println!("cargo:rerun-if-changed={}", handbooks.display());

    let pdfjs = root.join("node_modules").join("pdfjs-dist");
    let pdfjs_dist = dist_web.join("vendor").join("pdfjs");
    fs::create_dir_all(&pdfjs_dist).expect("failed to create PDF.js destination");
    for file in ["pdf.min.mjs", "pdf.worker.min.mjs"] {
        fs::copy(pdfjs.join("build").join(file), pdfjs_dist.join(file))
            .unwrap_or_else(|e| panic!("failed to stage PDF.js {file}: {e}"));
    }
    fs::copy(pdfjs.join("LICENSE"), pdfjs_dist.join("LICENSE"))
        .expect("failed to stage PDF.js license");
    for dir in ["cmaps", "standard_fonts", "iccs", "wasm"] {
        copy_dir_recursive(&pdfjs.join(dir), &pdfjs_dist.join(dir));
    }

    // KaTeX renders the LaTeX maths in Term Final Practice.
    let katex = root.join("node_modules").join("katex");
    let katex_dist = dist_web.join("vendor").join("katex");
    fs::create_dir_all(katex_dist.join("contrib")).expect("failed to create KaTeX destination");
    for file in ["katex.min.js", "katex.min.css", "contrib/auto-render.min.js"] {
        fs::copy(katex.join("dist").join(file), katex_dist.join(file))
            .unwrap_or_else(|e| panic!("failed to stage KaTeX {file}: {e}"));
    }
    fs::copy(katex.join("LICENSE"), katex_dist.join("LICENSE")).expect("failed to stage KaTeX license");
    copy_dir_recursive(&katex.join("dist").join("fonts"), &katex_dist.join("fonts"));
    println!("cargo:rerun-if-changed={}", root.join("package-lock.json").display());

    tauri_build::build();
}

fn copy_dir_recursive(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).unwrap_or_else(|e| {
        panic!("failed to create directory {}: {}", dst.display(), e);
    });
    let entries = fs::read_dir(src).unwrap_or_else(|e| {
        panic!("failed to read directory {}: {}", src.display(), e);
    });
    for entry in entries {
        let entry = entry.expect("failed to read dir entry");
        let ft = entry.file_type().expect("failed to read file type");
        let dest = dst.join(entry.file_name());
        if ft.is_dir() {
            copy_dir_recursive(&entry.path(), &dest);
        } else {
            fs::copy(entry.path(), &dest).unwrap_or_else(|e| {
                panic!("failed to copy {}: {}", entry.path().display(), e);
            });
        }
    }
}
