//! Shapes and their areas.
//!
//! Generated: do not edit.

#![allow(dead_code)]

use std::fmt::{self, Display};
use std::collections::HashMap as Map;

/// A shape in the plane.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Shape {
    /// A circle around the origin.
    Circle { radius: f64 },
    Rect(f64, f64),
    Point,
}

pub trait Measured: std::fmt::Debug {
    /// The area, in square units.
    fn area(&self) -> f64;

    fn describe(&self) -> String {
        format!("area {:.2}", self.area())
    }
}

impl Measured for Shape {
    fn area(&self) -> f64 {
        match *self {
            Shape::Circle { radius } => std::f64::consts::PI * (radius * radius),
            Shape::Rect(w, h) => w * h,
            Shape::Point => 0.0,
        }
    }
}

impl Display for Shape {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:?}", self)
    }
}

/// Sums the area of every shape.
pub fn total_area<T>(shapes: impl IntoIterator<Item = T>) -> f64
where
    T: Measured,
{
    shapes.into_iter().map(|s| s.area()).sum()
}

pub fn largest(shapes: &[Shape]) -> Option<&Shape> {
    let mut best: Option<&Shape> = None;
    for shape in shapes {
        if let Some(current) = best && current.area() >= shape.area() {
            continue;
        }
        best = Some(shape);
    }
    best
}

pub const UNIT: Shape = Shape::Circle { radius: 1.0 };

static NAMES: &[&str] = &["circle", "rect", "point"];

pub type Registry = Map<String, Shape>;

#[derive(Debug, Default)]
pub struct Counter<'a> {
    /// What is counted.
    pub label: &'a str,
    count: usize,
}

impl<'a> Counter<'a> {
    pub const START: usize = 0;

    pub fn new(label: &'a str) -> Self {
        Self { label, count: Self::START }
    }

    pub fn tick(&mut self) -> usize {
        self.count += 1;
        self.count
    }
}

pub(crate) mod helpers {
    use super::Shape;

    pub(crate) fn square(side: f64) -> Shape {
        Shape::Rect(side, side)
    }
}

macro_rules! square { ($side:expr) => { helpers::square($side) }; }
