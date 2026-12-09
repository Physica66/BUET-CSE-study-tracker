export interface SeedTopic {
  moduleGroup: string;
  title: string;
  description: string;
}

export interface SeedCourse {
  code: string;
  title: string;
  type: "theory" | "sessional";
  credits: number;
  hoursPerWeek: number;
  oldEquivalent: string | null;
  prerequisite: string | null;
  color: string;
  syllabusRaw: string;
  topics: SeedTopic[];
}

export interface SeedTerm {
  code: string;
  name: string;
  courses: SeedCourse[];
}

/**
 * Official BUET CSE Undergraduate Course Information Booklet (November 2023)
 * Level 1 Term 2 is fully seeded with atomic syllabus topics; additional terms
 * can be added from this catalog anytime via the Term Switcher.
 */
export const BUET_CSE_CURRICULUM: SeedTerm[] = [
  {
    code: "1-2",
    name: "Level 1 Term 2",
    courses: [
      {
        code: "CSE 105",
        title: "Data Structures and Algorithms I",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 203",
        prerequisite: "CSE 101, CSE 103",
        color: "#9B1C24",
        syllabusRaw:
          "Introduction to algorithms; Asymptotic analysis: growth of functions, O, Omega, Theta, o, omega notations; Correctness proof of algorithms; Analysis of algorithms: Master theorem, etc.; Elementary data structures: arrays, linked lists, stacks, queues, trees and tree traversals, graphs and graph representations, heaps, binary search trees; Graph traversals: DFS, BFS, applications of DFS and BFS; Methods for the design of efficient algorithms: divide and conquer, greedy methods, dynamic programming; Sorting: sorting algorithms, sorting in linear time; Lower bound theory; Data structures for set operations.",
        topics: [
          {
            moduleGroup: "Analysis & Proofs",
            title: "Asymptotic Analysis & Growth of Functions",
            description: "O, Ω, Θ, o, ω notations, asymptotic comparisons, and runtime modeling.",
          },
          {
            moduleGroup: "Analysis & Proofs",
            title: "Algorithm Correctness Proofs",
            description: "Loop invariants, induction proofs, and termination arguments.",
          },
          {
            moduleGroup: "Analysis & Proofs",
            title: "Recurrence Analysis & Master Theorem",
            description: "Substitution method, recursion trees, and Master theorem cases.",
          },
          {
            moduleGroup: "Elementary Data Structures",
            title: "Arrays & Linked Lists",
            description: "Dynamic arrays, singly/doubly/circular linked lists, and complexity tradeoffs.",
          },
          {
            moduleGroup: "Elementary Data Structures",
            title: "Stacks & Queues",
            description: "Array/linked implementations, circular queues, deque, and classic applications.",
          },
          {
            moduleGroup: "Trees & Heaps",
            title: "Trees & Tree Traversals",
            description: "Rooted/binary trees, preorder, inorder, postorder, level-order traversals.",
          },
          {
            moduleGroup: "Trees & Heaps",
            title: "Binary Search Trees (BST)",
            description: "Search, insert, delete, successor/predecessor, and height analysis.",
          },
          {
            moduleGroup: "Trees & Heaps",
            title: "Heaps & Priority Queues",
            description: "Binary max/min heaps, heapify, build-heap O(n) proof, and heapsort.",
          },
          {
            moduleGroup: "Graphs",
            title: "Graph Representations & BFS",
            description: "Adjacency list vs. matrix, BFS traversal, shortest paths in unweighted graphs.",
          },
          {
            moduleGroup: "Graphs",
            title: "DFS & Graph Applications",
            description: "Discovery/finish times, edge classification, topological sort, cycle detection, SCC/bridges.",
          },
          {
            moduleGroup: "Algorithm Design Paradigms",
            title: "Divide and Conquer",
            description: "Merge sort, quicksort, closest pair / Strassen / binary search patterns.",
          },
          {
            moduleGroup: "Algorithm Design Paradigms",
            title: "Greedy Algorithms",
            description: "Greedy-choice property, activity selection, Huffman coding, fractional knapsack.",
          },
          {
            moduleGroup: "Algorithm Design Paradigms",
            title: "Dynamic Programming",
            description: "Optimal substructure, overlapping subproblems, memoization vs. tabulation (LCS, Knapsack, MCM, Edit Distance).",
          },
          {
            moduleGroup: "Sorting & Sets",
            title: "Sorting Algorithms & Linear-Time Sorting",
            description: "Comparison sorts, Counting Sort, Radix Sort, Bucket Sort, stability.",
          },
          {
            moduleGroup: "Sorting & Sets",
            title: "Lower Bound Theory",
            description: "Decision tree model, Ω(n log n) lower bound for comparison sorting.",
          },
          {
            moduleGroup: "Sorting & Sets",
            title: "Data Structures for Set Operations",
            description: "Disjoint Set Union (Union-Find), union by rank, path compression.",
          },
        ],
      },
      {
        code: "CSE 106",
        title: "Data Structures and Algorithms I Sessional",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 204",
        prerequisite: null,
        color: "#C2410C",
        syllabusRaw: "Sessional based on CSE 105.",
        topics: [
          {
            moduleGroup: "Core Labs",
            title: "List, Stack & Queue Implementations",
            description: "Array and linked-list ADTs with strict memory/time bounds.",
          },
          {
            moduleGroup: "Core Labs",
            title: "BST & Priority Queue / Heap Lab",
            description: "Implementing BST operations and binary heap priority queues.",
          },
          {
            moduleGroup: "Core Labs",
            title: "Graph Traversal (BFS/DFS) Lab",
            description: "Shortest paths, connected components, topological ordering problems.",
          },
          {
            moduleGroup: "Core Labs",
            title: "Divide & Conquer, Greedy & DP Labs",
            description: "Timed offline/online coding tasks on D&C, greedy, and dynamic programming.",
          },
        ],
      },
      {
        code: "CSE 107",
        title: "Object Oriented Programming Language",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 107",
        prerequisite: "CSE 101",
        color: "#1D4ED8",
        syllabusRaw:
          "Philosophy of object oriented programming (OOP); Basic principles of OOP: abstraction, encapsulation, polymorphism, inheritance; Advantages of OOP over structured programming; C++: Classes and objects: specifying a class, access specifiers; Functions: inline functions, friend functions; Constructors and destructors; Operator overloading and type conversions; Inheritance: single inheritance, multilevel inheritance, multiple inheritance; Polymorphism: function overloading, virtual functions, pure virtual functions; Templates: class templates, function templates, introduction to the standard template library (STL); Java: Nested and Inner classes; Local variable type inference; Strings: String, StringBuffer, StringBuilder; Inheritance: abstract class and anonymous subclasses, object class; Access protection with package; Interface; Exception; Thread: multithreading, Introduction to Java concurrency utilities; Generics and collections; Stream API and lambda expressions; Networking: ServerSocket, Socket.",
        topics: [
          {
            moduleGroup: "OOP Foundations",
            title: "OOP Philosophy & Core Principles",
            description: "Abstraction, encapsulation, inheritance, polymorphism, advantages over structured programming.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "C++ Classes, Objects & Access Specifiers",
            description: "Class specification, public/private/protected, this pointer, static members.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "Inline & Friend Functions",
            description: "Inline expansion tradeoffs, friend functions, and friend classes.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "Constructors, Destructors & Copy Semantics",
            description: "Default/parameterized/copy constructors, shallow vs. deep copy, destructors.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "Operator Overloading & Type Conversions",
            description: "Member vs. friend operator overloading, unary/binary ops, user-defined conversions.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "C++ Inheritance & Diamond Problem",
            description: "Single, multilevel, multiple inheritance, virtual base classes, constructor order.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "C++ Polymorphism & Virtual Functions",
            description: "Function overloading, virtual functions, vtable concept, pure virtual functions & abstract classes.",
          },
          {
            moduleGroup: "C++ OOP",
            title: "C++ Templates & STL Basics",
            description: "Function templates, class templates, specialization, intro to STL containers/iterators.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Java Classes, Nested/Inner Classes & var",
            description: "Static nested, inner, local/anonymous classes, local variable type inference.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Java Strings (String, StringBuffer, StringBuilder)",
            description: "Immutability, string pool, mutable builders, thread-safety differences.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Java Inheritance, Packages & Interfaces",
            description: "Abstract classes, Object class, package access protection, interfaces & default methods.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Java Exception Handling",
            description: "Checked vs. unchecked exceptions, try-catch-finally, throw/throws, custom exceptions.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Java Multithreading & Concurrency",
            description: "Thread lifecycle, Runnable, synchronization, wait/notify, Java concurrency utilities.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Generics, Collections, Streams & Lambdas",
            description: "Generic types/wildcards, List/Set/Map collections, lambda expressions, Stream API pipelines.",
          },
          {
            moduleGroup: "Java OOP",
            title: "Java Networking (Socket & ServerSocket)",
            description: "TCP client-server architecture, Socket, ServerSocket, I/O streams over network.",
          },
        ],
      },
      {
        code: "CSE 108",
        title: "Object Oriented Programming Language Sessional",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 108",
        prerequisite: null,
        color: "#0284C7",
        syllabusRaw: "Sessional based on CSE 107; A project work will be included.",
        topics: [
          {
            moduleGroup: "C++ Offlines",
            title: "C++ Classes, Copy Constructor & Operator Overloading",
            description: "Memory-safe C++ class design with dynamic allocation and overloaded operators.",
          },
          {
            moduleGroup: "Java Offlines",
            title: "Java Inheritance, Collections & Threading Labs",
            description: "Object modeling, exception handling, and multithreaded synchronization tasks.",
          },
          {
            moduleGroup: "Term Project",
            title: "JavaFX & Socket Networking Term Project",
            description: "End-to-end OOP application design, UI architecture, client-server protocol, and defense.",
          },
        ],
      },
      {
        code: "MATH 143",
        title: "Linear Algebra",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "MATH 247 (partial)",
        prerequisite: null,
        color: "#6D28D9",
        syllabusRaw:
          "Introduction to vectors, their products, matrices and systems of linear equations; Solving linear equations: Gaussian elimination, inverse and transpose of a matrix, factorization into A = LU; Vector spaces and subspaces: four fundamental subspaces, solving Ax = 0 and Ax = b, independence, basis and dimension, dimensions of the four subspaces; Orthogonality: orthogonality of the four subspaces, projections, least squares, orthonormal bases and Gram-Schmidt; Determinants: properties, formulas, Cramer's rule, inverses and volumes; Eigenvalues and eigenvectors: eigendecomposition, systems of differential equations, symmetric and positive definite matrices; Singular value decomposition (SVD): bases and matrices in the SVD, geometry of the SVD; Linear transformations: the matrices of linear transformations; Complex vectors and matrices: complex numbers, polar coordinates, Hermitian and unitary matrices; Applications of linear algebra in computer science and engineering.",
        topics: [
          {
            moduleGroup: "Linear Systems & Matrices",
            title: "Vectors, Dot Products & Matrix Operations",
            description: "Linear combinations, column/row views of Ax, transpose, and matrix algebra.",
          },
          {
            moduleGroup: "Linear Systems & Matrices",
            title: "Gaussian Elimination, Inverses & A = LU",
            description: "Elimination matrices, pivots, permutations (PA=LU), Gauss-Jordan inversion.",
          },
          {
            moduleGroup: "Vector Spaces",
            title: "Vector Spaces, Subspaces & Nullspace (Ax = 0)",
            description: "Column space, nullspace, RREF, pivot/free variables, special solutions.",
          },
          {
            moduleGroup: "Vector Spaces",
            title: "Complete Solution to Ax = b, Basis & Dimension",
            description: "Linear independence, spanning sets, basis, rank, and the four fundamental subspaces.",
          },
          {
            moduleGroup: "Orthogonality",
            title: "Orthogonality of Subspaces & Projections",
            description: "Orthogonal complements, projection onto lines/subspaces, projection matrices.",
          },
          {
            moduleGroup: "Orthogonality",
            title: "Least Squares & Gram-Schmidt (A = QR)",
            description: "Normal equations AᵀAx̂ = Aᵀb, orthonormal matrices Q, Gram-Schmidt orthogonalization.",
          },
          {
            moduleGroup: "Determinants",
            title: "Determinants, Cramer's Rule & Volumes",
            description: "Determinant properties, cofactors, big formula, inverse via adjugate, geometric volume.",
          },
          {
            moduleGroup: "Eigenvalues & SVD",
            title: "Eigenvalues, Eigenvectors & Diagonalization",
            description: "Characteristic polynomial, A = SΛS⁻¹, powers of matrices, systems of ODEs.",
          },
          {
            moduleGroup: "Eigenvalues & SVD",
            title: "Symmetric & Positive Definite Matrices",
            description: "Spectral theorem (QΛQᵀ), quadratic forms, positive definiteness tests.",
          },
          {
            moduleGroup: "Eigenvalues & SVD",
            title: "Singular Value Decomposition (SVD)",
            description: "A = UΣVᵀ, orthogonal bases for all 4 subspaces, geometric meaning & low-rank approximation.",
          },
          {
            moduleGroup: "Transformations & Complex",
            title: "Linear Transformations & Matrix Representations",
            description: "Change of basis, matrix of T with respect to input/output bases, similarity.",
          },
          {
            moduleGroup: "Transformations & Complex",
            title: "Complex Vectors, Hermitian & Unitary Matrices",
            description: "Complex inner products, conjugate transpose, Hermitian/unitary properties & CS applications.",
          },
        ],
      },
      {
        code: "CHEM 113",
        title: "Chemistry",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "CHEM 113",
        prerequisite: null,
        color: "#0F766E",
        syllabusRaw:
          "Quantum concept in atomic structure, VSEPRT; molecular geometry, Quantum concept in bonding; VBT and MOT, Frontier MOT and electronic transition, Silicon chemistry, Properties of solutions, Colloid and Nanochemistry, Phase rule and phase diagram; Energy and chemistry, Electrochemistry; electrolytic conduction, corrosion, devices for energy storage, Chemistry of biodegradable and conductive polymer; LED, LCD/touch screen, Chemistry of proteins, nucleic acids (DNA, RNA), carbohydrates and lipids; Introduction to computational chemistry; Design of new molecules, materials and drug.",
        topics: [
          {
            moduleGroup: "Atomic & Molecular Structure",
            title: "Quantum Atomic Structure & VSEPRT",
            description: "Quantum numbers, orbitals, hybridization, VSEPR molecular geometry predictions.",
          },
          {
            moduleGroup: "Atomic & Molecular Structure",
            title: "Bonding Theories (VBT, MOT & Frontier MOT)",
            description: "Valence bond theory, MO diagrams, HOMO-LUMO frontier orbitals, electronic transitions.",
          },
          {
            moduleGroup: "Materials & Physical Chemistry",
            title: "Silicon Chemistry & Semiconductor Materials",
            description: "Silicates, silicones, ultra-pure silicon, doping and electronic material chemistry.",
          },
          {
            moduleGroup: "Materials & Physical Chemistry",
            title: "Solutions, Colloids & Nanochemistry",
            description: "Colligative properties, colloidal dispersions, synthesis & properties of nanomaterials.",
          },
          {
            moduleGroup: "Materials & Physical Chemistry",
            title: "Phase Rule & Phase Diagrams",
            description: "Gibbs phase rule, one-component (water/CO₂) and two-component eutectic phase diagrams.",
          },
          {
            moduleGroup: "Energy & Electrochemistry",
            title: "Electrochemistry, Conduction & Corrosion",
            description: "Electrolytic conductance, Nernst equation, electrochemical corrosion mechanisms & prevention.",
          },
          {
            moduleGroup: "Energy & Electrochemistry",
            title: "Energy Storage Devices (Batteries & Fuel Cells)",
            description: "Li-ion batteries, supercapacitors, fuel cells, and chemical energy conversion.",
          },
          {
            moduleGroup: "Polymers & Display Chemistry",
            title: "Biodegradable & Conductive Polymers, LED/LCD",
            description: "Conducting polymers, OLED/LED principles, liquid crystals (LCD) & touch-screen chemistry.",
          },
          {
            moduleGroup: "Biomolecules & Computation",
            title: "Biomolecules (Proteins, DNA/RNA, Carbs, Lipids)",
            description: "Chemical structures, bonding, and biological roles of core macromolecules.",
          },
          {
            moduleGroup: "Biomolecules & Computation",
            title: "Computational Chemistry & Molecular Design",
            description: "Molecular modeling basics, QSAR, rational material and drug design.",
          },
        ],
      },
      {
        code: "CHEM 118",
        title: "Chemistry Sessional",
        type: "sessional",
        credits: 0.75,
        hoursPerWeek: 1.5,
        oldEquivalent: "CHEM 114",
        prerequisite: null,
        color: "#059669",
        syllabusRaw:
          "Determination of the concentration of battery acid, study of redox system (iodometric study of copper determination), calorimetric determination of heat of reaction, Molecular geometry model based on VSEPRT, phase diagram.",
        topics: [
          {
            moduleGroup: "Experiments",
            title: "Battery Acid Concentration & Iodometric Redox",
            description: "Acid-base titration of battery acid and iodometric determination of copper.",
          },
          {
            moduleGroup: "Experiments",
            title: "Calorimetry, VSEPR Modeling & Phase Diagram",
            description: "Heat of reaction calorimetry, 3D VSEPR geometry lab, and phase diagram construction.",
          },
        ],
      },
      {
        code: "ME 165",
        title: "Basic Mechanical Engineering",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "ME 165",
        prerequisite: null,
        color: "#B45309",
        syllabusRaw:
          "Statics of particles and rigid bodies; Forces in trusses and frames; Relative motion; Kinematics of particles: Newton's Second Law of Motion; Kinematics of rigid bodies. Introduction to Robotics; Plane, rotational and spatial motion with applications to manipulators; Geometric configurations: structural elements, linkage, arms and grippers; Motion characteristics. Sources of energy: conventional and renewable; Introduction to IC engines, Refrigeration and Air conditioning systems.",
        topics: [
          {
            moduleGroup: "Mechanics (Statics & Dynamics)",
            title: "Statics of Particles & Rigid Bodies",
            description: "Force vectors, moments, couples, equilibrium equations, and free-body diagrams (FBD).",
          },
          {
            moduleGroup: "Mechanics (Statics & Dynamics)",
            title: "Forces in Trusses & Frames",
            description: "Method of joints, method of sections, zero-force members, frames and machines.",
          },
          {
            moduleGroup: "Mechanics (Statics & Dynamics)",
            title: "Kinematics of Particles & Relative Motion",
            description: "Rectilinear/curvilinear motion, normal-tangential coordinates, relative velocity/acceleration.",
          },
          {
            moduleGroup: "Mechanics (Statics & Dynamics)",
            title: "Newton's Second Law & Rigid Body Kinematics",
            description: "Kinetics of particles, translation, fixed-axis rotation, general plane motion, instantaneous center.",
          },
          {
            moduleGroup: "Robotics Fundamentals",
            title: "Introduction to Robotics & Manipulator Geometry",
            description: "DOF, structural links, joints, Cartesian/cylindrical/spherical/articulated arms & grippers.",
          },
          {
            moduleGroup: "Robotics Fundamentals",
            title: "Plane, Rotational & Spatial Motion in Robotics",
            description: "Homogeneous transformation matrices, rotation matrices, forward kinematics & motion characteristics.",
          },
          {
            moduleGroup: "Thermal & Energy Systems",
            title: "Conventional & Renewable Energy Sources",
            description: "Fossil, nuclear, solar, wind, hydro energy conversion overview and efficiencies.",
          },
          {
            moduleGroup: "Thermal & Energy Systems",
            title: "Internal Combustion (IC) Engines",
            description: "2-stroke vs. 4-stroke, SI (Otto) vs. CI (Diesel) cycles, indicator diagrams, efficiency.",
          },
          {
            moduleGroup: "Thermal & Energy Systems",
            title: "Refrigeration & Air Conditioning Systems",
            description: "Vapor compression cycle, COP, refrigerants, psychrometry & air-conditioning basics.",
          },
        ],
      },
      {
        code: "ME 174",
        title: "Mechanical Engineering Drawing and CAD",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "ME 174",
        prerequisite: null,
        color: "#64748B",
        syllabusRaw:
          "Introduction; Instruments and their uses; Third angle projection; Orthographic drawing; Isometric views; Sectional views; Introduction to computer graphic software: Computer aided design (CAD).",
        topics: [
          {
            moduleGroup: "Manual Drawing",
            title: "Drawing Instruments & Third-Angle Projection",
            description: "Line conventions, lettering, dimensioning, and third-angle orthographic projection.",
          },
          {
            moduleGroup: "Manual Drawing",
            title: "Orthographic, Isometric & Sectional Views",
            description: "Multi-view projection, isometric sketching, full/half sectional cuts.",
          },
          {
            moduleGroup: "CAD Software",
            title: "AutoCAD / 3D CAD Modeling Plates",
            description: "2D CAD drafting, layers, constraints, and 3D solid modeling assignments.",
          },
        ],
      },
    ],
  },
  // Additional terms from the Nov 2023 Booklet so user can unlock future terms anytime
  {
    code: "2-1",
    name: "Level 2 Term 1",
    courses: [
      {
        code: "CSE 205",
        title: "Digital Logic Design",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 205",
        prerequisite: null,
        color: "#9B1C24",
        syllabusRaw:
          "Boolean algebra, minimization, combinational logic, flip-flops, synchronous & asynchronous sequential circuits, registers, counters, RAM/ROM, PLA.",
        topics: [
          { moduleGroup: "Combinational", title: "Boolean Algebra & Minimization (K-Map, Quine-McCluskey)", description: "Canonical forms, gates, and SOP/POS minimization." },
          { moduleGroup: "Combinational", title: "Arithmetic, Decoders, Encoders & Multiplexers", description: "Adders, MUX/DEMUX, and combinational building blocks." },
          { moduleGroup: "Sequential", title: "Flip-Flops, Latches & Clocked Sequential Circuits", description: "State diagrams, Mealy/Moore machines, state minimization." },
          { moduleGroup: "Sequential", title: "Registers, Counters & Memory/PLA", description: "Sync/async counters, RAM/ROM internals, PLA design." },
        ],
      },
      {
        code: "CSE 206",
        title: "Digital Logic Design Sessional",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 206",
        prerequisite: null,
        color: "#C2410C",
        syllabusRaw: "Sessional based on CSE 205 including 4-bit ALU design and implementation.",
        topics: [
          { moduleGroup: "Labs", title: "Logic Gate & Combinational Breadboard Labs", description: "Hardware simulation and IC verification." },
          { moduleGroup: "Project", title: "4-bit ALU Design & Implementation", description: "Complete ALU architecture, simulation, and hardware build." },
        ],
      },
      {
        code: "CSE 207",
        title: "Data Structures and Algorithms II",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 207",
        prerequisite: "CSE 105",
        color: "#1D4ED8",
        syllabusRaw:
          "MST, shortest paths, max flow & bipartite matching; AVL, red-black, splay trees, skip list, Fibonacci/binomial heaps; Hashing; NP-completeness; Backtracking, branch & bound, approximation; String matching.",
        topics: [
          { moduleGroup: "Graph Algorithms", title: "MST & Shortest Path Algorithms", description: "Kruskal, Prim, Dijkstra, Bellman-Ford, Floyd-Warshall, Johnson." },
          { moduleGroup: "Graph Algorithms", title: "Maximum Flow & Bipartite Matching", description: "Ford-Fulkerson, Edmonds-Karp, Max-Flow Min-Cut, bipartite matching." },
          { moduleGroup: "Advanced DS", title: "Balanced BSTs, Advanced Heaps & Hashing", description: "AVL, Red-Black, Splay trees, Skip lists, Binomial/Fibonacci heaps, universal hashing." },
          { moduleGroup: "Hardness & Strings", title: "NP-Completeness, Approximation & String Matching", description: "Reductions, branch & bound, KMP, Rabin-Karp, suffix tries." },
        ],
      },
      {
        code: "CSE 208",
        title: "Data Structures and Algorithms II Sessional",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 208",
        prerequisite: null,
        color: "#0284C7",
        syllabusRaw: "Sessional based on CSE 207.",
        topics: [
          { moduleGroup: "Labs", title: "Graph, Flow, Balanced Tree & Hashing Offlines", description: "Implementation and stress-testing of advanced algorithms." },
        ],
      },
      {
        code: "CSE 215",
        title: "Database",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 215",
        prerequisite: null,
        color: "#0F766E",
        syllabusRaw:
          "Relational model, ER modeling, Relational algebra, SQL, Normalization, Storage & B+ tree/hash indexing, Query optimization, Transactions, Concurrency, Recovery, Distributed & NoSQL.",
        topics: [
          { moduleGroup: "Design & Query", title: "ER Model, Relational Algebra & SQL", description: "Schema design, relational queries, triggers, procedures." },
          { moduleGroup: "Internals", title: "Normalization, B+ Tree Indexing & Query Optimization", description: "1NF-BCNF, B+ trees, hash indices, cost-based plans." },
          { moduleGroup: "Transactions", title: "Transactions, Concurrency Control & Recovery", description: "ACID, 2PL, serializability, ARIES recovery, NoSQL." },
        ],
      },
      {
        code: "CSE 216",
        title: "Database Sessional",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "CSE 216",
        prerequisite: null,
        color: "#059669",
        syllabusRaw: "Sessional based on CSE 215; A project work will be included.",
        topics: [
          { moduleGroup: "Project", title: "SQL Labs & Full-Stack Database Project", description: "Schema design, PL/SQL, and term project." },
        ],
      },
      {
        code: "EEE 263",
        title: "Electronic Circuits",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "EEE 263",
        prerequisite: "EEE 163",
        color: "#B45309",
        syllabusRaw: "Diode, BJT, MOSFET characteristics, wave shaping, amplifiers, Op-Amps, 555 timers & oscillators.",
        topics: [
          { moduleGroup: "Devices", title: "Diode, BJT & MOSFET Characteristics", description: "Device curves, biasing, and wave-shaping circuits." },
          { moduleGroup: "Circuits", title: "Amplifiers, Op-Amps & Oscillators", description: "Small-signal analysis, Op-Amp circuits, 555 timers." },
        ],
      },
      {
        code: "EEE 264",
        title: "Electronic Circuits Sessional",
        type: "sessional",
        credits: 1.5,
        hoursPerWeek: 3.0,
        oldEquivalent: "EEE 264",
        prerequisite: null,
        color: "#64748B",
        syllabusRaw: "Sessional based on EEE 263.",
        topics: [
          { moduleGroup: "Labs", title: "Diode, BJT, MOSFET & Op-Amp Lab Experiments", description: "Oscilloscope verification and lab reports." },
        ],
      },
      {
        code: "MATH 241",
        title: "Advanced Calculus",
        type: "theory",
        credits: 3.0,
        hoursPerWeek: 3.0,
        oldEquivalent: "MATH 147 (partial)",
        prerequisite: "MATH 141",
        color: "#6D28D9",
        syllabusRaw: "Vector Calculus, Complex Calculus (Cauchy-Riemann, line integrals), Partial Differential Equations (PDE).",
        topics: [
          { moduleGroup: "Vector & Complex", title: "Vector Calculus & Identities", description: "Gradient, divergence, curl, Jacobian, Hessian, line integrals." },
          { moduleGroup: "Vector & Complex", title: "Complex Calculus & Analytic Functions", description: "Cauchy-Riemann equations, complex elementary functions & integrals." },
          { moduleGroup: "PDE", title: "Partial Differential Equations", description: "First/second order PDE classification and separation of variables." },
        ],
      },
    ],
  },
  {
    code: "2-2",
    name: "Level 2 Term 2",
    courses: [
      { code: "CSE 209", title: "Computer Architecture", type: "theory", credits: 3.0, hoursPerWeek: 3.0, oldEquivalent: "CSE 305", prerequisite: "CSE 205", color: "#9B1C24", syllabusRaw: "ISA, MIPS/ARM, Computer Arithmetic, Datapath & Pipelining, ILP, Cache & Virtual Memory, Multiprocessors.", topics: [{ moduleGroup: "Core", title: "ISA, Pipelining, Cache & Parallel Architecture", description: "MIPS/ARM, hazards, memory hierarchy, GPUs." }] },
      { code: "CSE 211", title: "Theory of Computation", type: "theory", credits: 3.0, hoursPerWeek: 3.0, oldEquivalent: "CSE 211", prerequisite: null, color: "#1D4ED8", syllabusRaw: "Finite automata, Regex, Pumping lemma, CFG, PDA, Turing machines, Decidability, P/NP complexity.", topics: [{ moduleGroup: "Core", title: "Automata, CFGs, Turing Machines & Complexity", description: "DFA/NFA, PDA, halting problem, Cook's theorem." }] },
      { code: "CSE 213", title: "Software Engineering", type: "theory", credits: 3.0, hoursPerWeek: 3.0, oldEquivalent: "CSE 307", prerequisite: null, color: "#0F766E", syllabusRaw: "SDLC, Requirements, UML, Design patterns, Refactoring, Testing & debugging.", topics: [{ moduleGroup: "Core", title: "SDLC, UML, Design Patterns & Testing", description: "Requirements, creational/structural/behavioral patterns, QA." }] },
      { code: "CSE 219", title: "Signals and Linear Systems", type: "theory", credits: 3.0, hoursPerWeek: 3.0, oldEquivalent: null, prerequisite: "MATH 141", color: "#B45309", syllabusRaw: "LTI systems, Convolution, Fourier Series/Transform, Sampling, Laplace & Z-Transform.", topics: [{ moduleGroup: "Core", title: "LTI Systems, Fourier, Laplace & Z-Transforms", description: "Time/frequency domain analysis and sampling theorem." }] },
      { code: "MATH 243", title: "Probability and Statistics", type: "theory", credits: 3.0, hoursPerWeek: 3.0, oldEquivalent: "MATH 245 (partial)", prerequisite: null, color: "#6D28D9", syllabusRaw: "Probability, Random Variables, Distributions, CLT, Confidence Intervals, Hypothesis Testing, Regression, ANOVA.", topics: [{ moduleGroup: "Core", title: "Probability, Distributions & Statistical Inference", description: "Bayes, discrete/continuous RVs, hypothesis testing, ANOVA." }] },
    ],
  },
];
