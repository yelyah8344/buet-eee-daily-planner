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
    for term in ["l1t1", "l1t2", "l2t1", "l2t2"] {
        copy_dir_recursive(&handbooks.join(term), &dist_web.join("handbooks").join(term));
    }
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
    let mathjs = root.join("node_modules").join("mathjs");
    let mathjs_dist = dist_web.join("vendor").join("mathjs");
    fs::create_dir_all(&mathjs_dist).expect("failed to create mathjs destination");
    for (source, name) in [
        ("lib/browser/math.js", "math.min.js"),
        ("lib/browser/math.js.LICENSE.txt", "math.js.LICENSE.txt"),
        ("LICENSE", "LICENSE"),
        ("NOTICE", "NOTICE"),
    ] {
        fs::copy(mathjs.join(source), mathjs_dist.join(name))
            .unwrap_or_else(|e| panic!("failed to stage mathjs {name}: {e}"));
    }

    let eecircuit = root.join("node_modules").join("eecircuit-engine");
    let eecircuit_dist = dist_web.join("vendor").join("eecircuit");
    let ngspice_copying = root.join("vendor/eecircuit/NGSPICE-COPYING.txt");
    fs::create_dir_all(&eecircuit_dist).expect("failed to create simulator destination");
    for (source, name) in [
        (eecircuit.join("dist/eecircuit-engine.mjs"), "eecircuit-engine.mjs"),
        (eecircuit.join("LICENSE"), "LICENSE"),
        (ngspice_copying.clone(), "NGSPICE-COPYING.txt"),
    ] {
        fs::copy(source, eecircuit_dist.join(name))
            .unwrap_or_else(|e| panic!("failed to stage simulator {name}: {e}"));
    }
    println!("cargo:rerun-if-changed={}", ngspice_copying.display());
    println!("cargo:rerun-if-changed={}", root.join("package-lock.json").display());

    println!("cargo:rerun-if-changed=icons");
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
