import * as THREE from './three.module.js';

const sourceCanvas = document.getElementById('designCanvas');
const view2d = document.getElementById('designCanvas2d');
const view3d = document.getElementById('designCanvas3d');
const canvasHost = document.getElementById('designCanvas3dSurface');
const textureCanvas = document.createElement('canvas');
textureCanvas.width = 512;
textureCanvas.height = 512;
const textureContext = textureCanvas.getContext('2d');
const texture = new THREE.CanvasTexture(textureCanvas);
texture.colorSpace = THREE.SRGBColorSpace;
texture.anisotropy = 8;

let renderer;
let camera;
let model;
let strapMaterial;
let isDragging = false;
let pointerX = 0;
let pointerY = 0;

function refreshTexture(source, color) {
    if (source) {
        textureContext.clearRect(0, 0, textureCanvas.width, textureCanvas.height);
        textureContext.drawImage(source, 165, 180, 370, 340, 0, 0, textureCanvas.width, textureCanvas.height);
        texture.needsUpdate = true;
    }
    if (strapMaterial && color) strapMaterial.color.set(color);
}

function resizeRenderer() {
    if (!renderer || !view3d || view3d.hidden) return;
    const bounds = view3d.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(bounds.width, bounds.height, false);
    camera.aspect = bounds.width / bounds.height;
    camera.updateProjectionMatrix();
}

try {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f0ece4');
    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.05, 6.4);
    renderer = new THREE.WebGLRenderer({ canvas: canvasHost, antialias: true, alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene.add(new THREE.HemisphereLight('#fffaf1', '#877761', 2.2));
    const keyLight = new THREE.DirectionalLight('#fff7e8', 3.4);
    keyLight.position.set(-3.5, 4.5, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#dce5f2', 1.4);
    fillLight.position.set(4, 1, 3);
    scene.add(fillLight);

    const fabricShape = new THREE.Shape();
    fabricShape.moveTo(-1.28, -1.08);
    fabricShape.lineTo(1.28, -1.08);
    fabricShape.quadraticCurveTo(1.43, -1.08, 1.42, -0.91);
    fabricShape.lineTo(1.30, 0.91);
    fabricShape.quadraticCurveTo(1.29, 1.08, 1.12, 1.08);
    fabricShape.lineTo(-1.12, 1.08);
    fabricShape.quadraticCurveTo(-1.29, 1.08, -1.30, 0.91);
    fabricShape.lineTo(-1.42, -0.91);
    fabricShape.quadraticCurveTo(-1.43, -1.08, -1.28, -1.08);

    const bagGroup = new THREE.Group();
    const frontFabric = new THREE.MeshStandardMaterial({
        map: texture,
        color: '#ffffff',
        roughness: 0.92,
        metalness: 0
    });
    const edgeFabric = new THREE.MeshStandardMaterial({
        color: '#d9c4a4',
        roughness: 0.95,
        metalness: 0
    });
    const bodyGeometry = new THREE.ExtrudeGeometry(fabricShape, {
        depth: 0.2,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.035,
        bevelThickness: 0.035,
        curveSegments: 12
    });
    bodyGeometry.computeVertexNormals();
    const body = new THREE.Mesh(bodyGeometry, [frontFabric, edgeFabric]);
    body.castShadow = true;
    body.receiveShadow = true;
    bagGroup.add(body);

    strapMaterial = new THREE.MeshStandardMaterial({
        color: '#d9c4a4',
        roughness: 0.9,
        metalness: 0
    });
    const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.78, 0.99, -0.045),
        new THREE.Vector3(-0.80, 1.42, -0.045),
        new THREE.Vector3(-0.63, 1.78, -0.045),
        new THREE.Vector3(0, 1.88, -0.045),
        new THREE.Vector3(0.63, 1.78, -0.045),
        new THREE.Vector3(0.80, 1.42, -0.045),
        new THREE.Vector3(0.78, 0.99, -0.045)
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 36, 0.075, 10, false), strapMaterial);
    handle.castShadow = true;
    bagGroup.add(handle);

    const stitchMaterial = new THREE.MeshStandardMaterial({ color: '#8b7158', roughness: 1 });
    const topSeam = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.018, 0.012), stitchMaterial);
    topSeam.position.set(0, 0.87, 0.207);
    bagGroup.add(topSeam);

    model = bagGroup;
    model.rotation.y = -0.16;
    scene.add(model);

    const ground = new THREE.Mesh(
        new THREE.CircleGeometry(1.5, 48),
        new THREE.MeshBasicMaterial({ color: '#8d7b65', transparent: true, opacity: 0.12 })
    );
    ground.scale.set(1, 0.22, 1);
    ground.position.set(0, -1.22, -0.25);
    scene.add(ground);

    const resizeObserver = new ResizeObserver(resizeRenderer);
    resizeObserver.observe(view3d);
    window.addEventListener('resize', resizeRenderer);

    canvasHost.addEventListener('pointerdown', event => {
        isDragging = true;
        pointerX = event.clientX;
        pointerY = event.clientY;
        canvasHost.setPointerCapture(event.pointerId);
    });
    canvasHost.addEventListener('pointermove', event => {
        if (!isDragging || !model) return;
        const dx = event.clientX - pointerX;
        const dy = event.clientY - pointerY;
        pointerX = event.clientX;
        pointerY = event.clientY;
        model.rotation.y += dx * 0.009;
        model.rotation.x = Math.max(-0.42, Math.min(0.42, model.rotation.x + dy * 0.006));
    });
    const stopDragging = () => { isDragging = false; };
    canvasHost.addEventListener('pointerup', stopDragging);
    canvasHost.addEventListener('pointercancel', stopDragging);
    canvasHost.addEventListener('wheel', event => {
        event.preventDefault();
        camera.position.z = Math.max(4.8, Math.min(8, camera.position.z + event.deltaY * 0.004));
    }, { passive: false });

    document.querySelectorAll('[data-preview-mode]').forEach(button => {
        button.addEventListener('click', () => {
            const use3d = button.dataset.previewMode === '3d';
            view2d.hidden = use3d;
            view3d.hidden = !use3d;
            document.querySelectorAll('[data-preview-mode]').forEach(option => {
                const active = option === button;
                option.classList.toggle('active', active);
                option.setAttribute('aria-pressed', String(active));
            });
            if (use3d) {
                refreshTexture(sourceCanvas, document.getElementById('bagColor').value);
                resizeRenderer();
                renderer.render(scene, camera);
            }
        });
    });

    window.update3dPreview = refreshTexture;
    refreshTexture(sourceCanvas, document.getElementById('bagColor').value);

    function render() {
        requestAnimationFrame(render);
        if (!view3d.hidden) renderer.render(scene, camera);
    }
    render();
} catch (error) {
    console.error('Unable to initialize 3D design preview:', error);
    view3d.textContent = 'Preview 3D tidak tersedia di browser ini. Gunakan mode Desain 2D.';
}
