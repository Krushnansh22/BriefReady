import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const NODE_INFO = {
  prism: {
    tag: 'EVIDENCE CHECK',
    title: 'Every line is checked',
    detail: 'Quote, wording, and meaning must all line up'
  },
  confirmed: {
    tag: 'CONFIRMED',
    title: 'Backed by the client’s words',
    detail: 'The exact quote was found and verified'
  },
  unclear: {
    tag: 'NEEDS REVIEW',
    title: 'Flagged for a closer look',
    detail: 'Vague wording, a dropped condition, or a conflict'
  },
  missing: {
    tag: 'MISSING',
    title: 'Not stated by the client',
    detail: 'An important decision still needs a question'
  },
  user_confirmed: {
    tag: 'TEAM DECISION',
    title: 'Recorded in the ledger',
    detail: 'Your choice, with a reason and a timestamp'
  }
};

export default function HeroScene3D() {
  const mountRef = useRef(null);
  const [hoveredKey, setHoveredKey] = useState('prism');
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 440;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.3, 8.2);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(5, 7, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe8ff47, 0.8);
    rimLight.position.set(-5, -3, 4);
    scene.add(rimLight);

    // Master rig that responds to mouse hover tilt
    const rig = new THREE.Group();
    scene.add(rig);

    const interactiveMeshes = [];
    const disposables = [];

    function track(obj) {
      disposables.push(obj);
      return obj;
    }

    // 1. Central Verification Prism (Lime core + Neo-brutalist black wireframe)
    const prismGroup = new THREE.Group();
    rig.add(prismGroup);

    const coreGeo = track(new THREE.OctahedronGeometry(1.35, 0));
    const coreMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe8ff47,
        roughness: 0.28,
        metalness: 0.08,
        flatShading: true
      })
    );
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.userData = { key: 'prism', baseScale: 1 };
    prismGroup.add(coreMesh);
    interactiveMeshes.push(coreMesh);

    const wireGeo = track(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.52, 0)));
    const wireMat = track(new THREE.LineBasicMaterial({ color: 0x111111 }));
    const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
    prismGroup.add(wireMesh);

    // 2. Orbital Verification Rings
    const ringGeo1 = track(new THREE.TorusGeometry(2.35, 0.03, 12, 80));
    const ringMat1 = track(new THREE.MeshBasicMaterial({ color: 0x111111 }));
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI * 0.36;
    ring1.rotation.y = Math.PI * 0.12;
    rig.add(ring1);

    const ringGeo2 = track(new THREE.TorusGeometry(2.95, 0.02, 10, 90));
    const ringMat2 = track(new THREE.MeshBasicMaterial({ color: 0x6e6b64, transparent: true, opacity: 0.55 }));
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI * 0.28;
    ring2.rotation.z = Math.PI * 0.18;
    rig.add(ring2);

    // 3. Four Status Nodes orbiting the prism
    const stateDefs = [
      { key: 'confirmed', color: 0x16a34a, angle: 0, radius: 2.35, yOffset: 0.45 },
      { key: 'unclear', color: 0xd97706, angle: Math.PI * 0.5, radius: 2.35, yOffset: -0.35 },
      { key: 'missing', color: 0xe11d48, angle: Math.PI, radius: 2.35, yOffset: 0.45 },
      { key: 'user_confirmed', color: 0x2563eb, angle: Math.PI * 1.5, radius: 2.35, yOffset: -0.35 }
    ];

    const stateNodes = stateDefs.map((def) => {
      const nodeGroup = new THREE.Group();
      const geo = track(new THREE.IcosahedronGeometry(0.36, 0));
      const mat = track(
        new THREE.MeshStandardMaterial({
          color: def.color,
          roughness: 0.3,
          metalness: 0.1,
          flatShading: true
        })
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { key: def.key, baseScale: 1 };
      nodeGroup.add(mesh);

      const edgesGeo = track(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.41, 0)));
      const edgesMat = track(new THREE.LineBasicMaterial({ color: 0x111111 }));
      nodeGroup.add(new THREE.LineSegments(edgesGeo, edgesMat));

      rig.add(nodeGroup);
      interactiveMeshes.push(mesh);
      return { ...def, group: nodeGroup, mesh };
    });

    // 4. Floating "Receipt" Cards in 3D space
    const receiptPositions = [
      { x: -2.7, y: 1.45, z: -0.8, rx: 0.2, ry: 0.4 },
      { x: 2.75, y: 1.25, z: -0.6, rx: -0.15, ry: -0.45 },
      { x: -2.4, y: -1.4, z: 0.4, rx: -0.2, ry: 0.35 },
      { x: 2.55, y: -1.35, z: 0.5, rx: 0.18, ry: -0.3 }
    ];

    const receiptCards = receiptPositions.map((pos, idx) => {
      const cardGroup = new THREE.Group();
      const cardGeo = track(new THREE.BoxGeometry(0.95, 0.56, 0.06));
      const cardMat = track(
        new THREE.MeshStandardMaterial({
          color: idx % 2 === 0 ? 0xffffff : 0xfaf8f4,
          roughness: 0.45
        })
      );
      const cardMesh = new THREE.Mesh(cardGeo, cardMat);
      cardGroup.add(cardMesh);

      const cardEdgeGeo = track(new THREE.EdgesGeometry(cardGeo));
      const cardEdgeMat = track(new THREE.LineBasicMaterial({ color: 0x111111 }));
      cardGroup.add(new THREE.LineSegments(cardEdgeGeo, cardEdgeMat));

      cardGroup.position.set(pos.x, pos.y, pos.z);
      cardGroup.rotation.set(pos.rx, pos.ry, 0);
      rig.add(cardGroup);
      return { group: cardGroup, baseY: pos.y, phase: idx * 1.4 };
    });

    // Pointer tracking & Raycaster
    const pointer = new THREE.Vector2(0, 0);
    const targetTilt = { x: 0, y: 0 };
    const raycaster = new THREE.Raycaster();
    let isPointerInside = false;
    let activeHoverKey = 'prism';

    function onPointerMove(e) {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointer.set(nx, ny);
      isPointerInside = true;
      targetTilt.y = nx * 0.55;
      targetTilt.x = -ny * 0.38;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      const nextKey = hits.length > 0 ? hits[0].object.userData.key : 'prism';
      if (nextKey !== activeHoverKey) {
        activeHoverKey = nextKey;
        setHoveredKey(nextKey);
      }
      container.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    }

    function onPointerLeave() {
      isPointerInside = false;
      targetTilt.x = 0;
      targetTilt.y = 0;
      activeHoverKey = 'prism';
      setHoveredKey('prism');
      container.style.cursor = 'default';
    }

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);

    // ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 280);
        const h = Math.max(entry.contentRect.height, 280);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Animation loop
    let frameId = 0;
    const clock = new THREE.Clock();

    function animate() {
      frameId = requestAnimationFrame(animate);
      const t = prefersReducedMotion ? 0 : clock.getElapsedTime();

      // Smooth mouse-reactive rig tilt
      rig.rotation.y += (targetTilt.y - rig.rotation.y) * 0.06;
      rig.rotation.x += (targetTilt.x - rig.rotation.x) * 0.06;

      // Central prism rotation & hover pulse
      const prismHovered = isPointerInside && activeHoverKey === 'prism';
      const prismSpeed = prismHovered ? 0.9 : 0.42;
      prismGroup.rotation.y = t * prismSpeed;
      prismGroup.rotation.z = Math.sin(t * 0.6) * 0.14;
      const targetPrismScale = prismHovered ? 1.09 : 1.0;
      coreMesh.scale.lerp(new THREE.Vector3(targetPrismScale, targetPrismScale, targetPrismScale), 0.1);

      // Rings
      ring1.rotation.z = t * 0.18;
      ring2.rotation.y = -t * 0.14;

      // Orbiting 4-state nodes
      stateNodes.forEach((node) => {
        const theta = node.angle + t * 0.35;
        node.group.position.set(
          Math.cos(theta) * node.radius,
          node.yOffset + Math.sin(t * 1.4 + node.angle) * 0.18,
          Math.sin(theta) * node.radius * 0.72
        );
        node.group.rotation.y = t * 0.8;
        node.group.rotation.x = t * 0.5;
        const isHovered = activeHoverKey === node.key;
        const s = isHovered ? 1.45 : 1.0;
        node.mesh.scale.lerp(new THREE.Vector3(s, s, s), 0.12);
      });

      // Floating receipt cards
      receiptCards.forEach((card) => {
        card.group.position.y = card.baseY + Math.sin(t * 1.1 + card.phase) * 0.14;
      });

      renderer.render(scene, camera);
    }

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      disposables.forEach((d) => {
        if (typeof d.dispose === 'function') d.dispose();
      });
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const info = NODE_INFO[hoveredKey] || NODE_INFO.prism;

  return (
    <div className="br-hero-3d-shell" aria-label="Interactive preview of how BriefReady checks evidence">
      <div className="br-hero-3d-topbar">
        <span className="br-mono-tag">HOVER THE NODES TO EXPLORE</span>
        <span className="br-hero-3d-dot" aria-hidden="true" />
      </div>

      {webglError ? (
        <div className="br-hero-3d-fallback">
          <div className="br-badge br-badge-confirmed">EVIDENCE-GROUNDED</div>
          <p>Every confirmed line is backed by a verbatim client quote.</p>
        </div>
      ) : (
        <div ref={mountRef} className="br-hero-3d-canvas" />
      )}

      <div className="br-hero-3d-hud" aria-live="polite">
        <span className={`br-hud-pill br-hud-${hoveredKey}`}>{info.tag}</span>
        <div className="br-hud-text">
          <strong>{info.title}</strong>
          <span>{info.detail}</span>
        </div>
      </div>
    </div>
  );
}
