import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CUBE_SIZE } from "./faceLayout.js";

export function createGameScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.sortObjects = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(4.8, 4.1, 5.4);
  camera.lookAt(0, 0, 0);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 4.6;
  controls.maxDistance = 9;
  controls.rotateSpeed = 0.72;

  const ambient = new THREE.AmbientLight(0xffffff, 2.4);
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(4, 7, 6);
  const rim = new THREE.DirectionalLight(0x7adfff, 2);
  rim.position.set(-4, 2, -4);

  scene.add(ambient, key, rim);
  scene.add(createCube());

  // Bounding sphere of the cube; camera must be far enough to fit it in both axes.
  const cubeBoundingRadius = (CUBE_SIZE * Math.sqrt(3)) / 2;
  const FIT_PADDING = 1.15;

  function getFitDistance(aspect) {
    const halfVerticalFov = THREE.MathUtils.degToRad(camera.fov) / 2;
    const halfHorizontalTan = Math.tan(halfVerticalFov) * Math.max(aspect, 0.01);

    return (
      Math.max(cubeBoundingRadius / Math.tan(halfVerticalFov), cubeBoundingRadius / halfHorizontalTan) * FIT_PADDING
    );
  }

  function frameCameraToViewport() {
    const fitDistance = getFitDistance(camera.aspect);
    controls.maxDistance = Math.max(9, fitDistance * 1.2);

    const currentDistance = camera.position.distanceTo(controls.target);

    if (currentDistance < fitDistance) {
      const direction = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(direction, fitDistance);
    }
  }

  function resize() {
    const { clientWidth, clientHeight } = canvas;

    if (clientWidth === 0 || clientHeight === 0) {
      return;
    }

    const pixelRatio = renderer.getPixelRatio();
    const targetWidth = Math.floor(clientWidth * pixelRatio);
    const targetHeight = Math.floor(clientHeight * pixelRatio);
    const needsResize = canvas.width !== targetWidth || canvas.height !== targetHeight;

    if (needsResize) {
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / clientHeight;
      frameCameraToViewport();
      camera.updateProjectionMatrix();
    }
  }

  return {
    renderer,
    scene,
    camera,
    controls,
    resize
  };
}

function createCube() {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
  // Basic material keeps large-board frames cheap; lighting still reads via the scene lights
  // on edges/arrows more than on the cube fill.
  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff
  });
  const cube = new THREE.Mesh(geometry, material);
  cube.castShadow = true;
  cube.receiveShadow = true;
  cube.userData.blocksArrowPicking = true;

  const edgeGeometry = new THREE.EdgesGeometry(geometry);
  const edges = new THREE.LineSegments(
    edgeGeometry,
    new THREE.LineBasicMaterial({
      color: 0xd9f4ff,
      transparent: true,
      opacity: 0.82
    })
  );

  group.add(cube, edges);
  return group;
}
